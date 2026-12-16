import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { forgetCachedUser } from '../auth/user-cache';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { escapeRegex } from '../../common/utils/regex';
import { digitsOf, topicsOf } from '../wa-alerts/wa-alert-fields';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { AuthProvider, User, UserDocument } from './schemas/user.schema';

/**
 * O argon2 traz um binding nativo: carregá-lo no topo custa abrir o .node em
 * todo cold start, mesmo nas requisições que nunca tocam em senha. Só o login,
 * o cadastro e a troca de senha precisam dele.
 */
async function argon2Lib(): Promise<typeof import('argon2')> {
  return import('argon2');
}

const DUPLICATE_KEY_ERROR = 11000;

function withProvider(current: AuthProvider[] | undefined, provider: AuthProvider): AuthProvider[] {
  const providers = current ?? [];

  return providers.includes(provider) ? providers : [...providers, provider];
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
}

/** Account that comes from the Google login: no password, identity from the id_token. */
export interface CreateGoogleUserInput {
  name: string;
  email: string;
  googleId: string;
  avatarUrl?: string;
}

export function toAuthenticatedUser(user: UserDocument): AuthenticatedUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    locale: user.locale,
    theme: user.theme,
    authProviders: user.authProviders ?? ['password'],
    whatsappAlertPhone: user.whatsappAlertPhone ?? '',
    whatsappAlerts: topicsOf(user.whatsappAlerts),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.get('createdAt') as Date | undefined,
    updatedAt: user.get('updatedAt') as Date | undefined,
  };
}

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly model: Model<User>) {}

  async create(input: CreateUserInput): Promise<UserDocument> {
    try {
      return await this.model.create({
        name: input.name,
        email: input.email,
        passwordHash: await this.hashPassword(input.password),
        authProviders: ['password'],
      });
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY_ERROR) {
        throw new ConflictException({
          code: 'EMAIL_IN_USE',
          message: 'Este e-mail já está em uso.',
        });
      }
      throw error;
    }
  }

  /** Creates the account of a Google login; it has no password until one is set. */
  async createFromGoogle(input: CreateGoogleUserInput): Promise<UserDocument> {
    try {
      return await this.model.create({
        name: input.name,
        email: input.email,
        googleId: input.googleId,
        avatarUrl: input.avatarUrl,
        authProviders: ['google'],
      });
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY_ERROR) {
        throw new ConflictException({
          code: 'EMAIL_IN_USE',
          message: 'Este e-mail já está em uso.',
        });
      }
      throw error;
    }
  }

  findByGoogleId(googleId: string): Promise<UserDocument | null> {
    return this.model.findOne({ googleId }).exec();
  }

  /** Links the Google account to an existing user, keeping the current password. */
  async linkGoogle(
    user: UserDocument,
    googleId: string,
    avatarUrl?: string,
  ): Promise<UserDocument> {
    user.googleId = googleId;
    user.authProviders = withProvider(user.authProviders, 'google');

    if (avatarUrl && !user.avatarUrl) {
      user.avatarUrl = avatarUrl;
    }

    forgetCachedUser(String(user._id));

    return user.save();
  }

  /** First password of an account created with Google. */
  async setPassword(id: string, password: string): Promise<void> {
    const user = await this.model.findById(id).select('+passwordHash').exec();

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' });
    }

    if (user.passwordHash) {
      throw new BadRequestException({
        code: 'PASSWORD_ALREADY_SET',
        message: 'Esta conta já tem senha. Use a troca de senha.',
      });
    }

    user.passwordHash = await this.hashPassword(password);
    user.authProviders = withProvider(user.authProviders, 'password');
    await user.save();
    forgetCachedUser(String(user._id));
  }

  /**
   * Password written by the recovery flow: there is no current password to
   * check, and an account created with Google gains the password provider.
   */
  async replacePassword(id: string | Types.ObjectId, password: string): Promise<void> {
    const user = await this.model.findById(id).select('+passwordHash').exec();

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' });
    }

    user.passwordHash = await this.hashPassword(password);
    user.authProviders = withProvider(user.authProviders, 'password');
    await user.save();
  }

  /** Unlinks Google; refused while the password is the only other way in. */
  async unlinkGoogle(id: string): Promise<void> {
    const user = await this.model.findById(id).select('+passwordHash').exec();

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' });
    }

    if (!user.googleId) {
      throw new NotFoundException({
        code: 'GOOGLE_NOT_LINKED',
        message: 'Nenhuma conta do Google vinculada.',
      });
    }

    if (!user.passwordHash) {
      throw new BadRequestException({
        code: 'PASSWORD_NOT_SET',
        message: 'Defina uma senha antes de desvincular a conta do Google.',
      });
    }

    user.googleId = undefined;
    user.authProviders = (user.authProviders ?? []).filter((provider) => provider !== 'google');
    await user.save();
    forgetCachedUser(id);
  }

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.model.findOne({ email: email.trim().toLowerCase() }).exec();
  }

  /** Accounts of the given e-mails; used by the import to match the assignees. */
  findManyByEmail(emails: string[]): Promise<UserDocument[]> {
    const wanted = [...new Set(emails.map((email) => email.trim().toLowerCase()))].filter(
      (email) => email.length > 0,
    );

    if (wanted.length === 0) {
      return Promise.resolve([]);
    }

    return this.model
      .find({ email: { $in: wanted } })
      .select('name email')
      .exec();
  }

  /** Name of each user, used for the labels of grouped task lists. */
  async namesByIds(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }

    const docs = await this.model
      .find({ _id: { $in: ids } })
      .select('name')
      .exec();

    return new Map(docs.map((doc) => [String(doc._id), doc.name]));
  }

  /** E-mail of each user, used by the notifications that go out by mail. */
  async emailsByIds(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }

    const docs = await this.model
      .find({ _id: { $in: ids } })
      .select('email')
      .exec();

    return new Map(docs.map((doc) => [String(doc._id), doc.email]));
  }

  /** Users among `ids` whose name or e-mail matches the term; used by the search. */
  async search(ids: Types.ObjectId[], term: string, limit: number): Promise<UserDocument[]> {
    if (ids.length === 0) {
      return [];
    }

    const match = new RegExp(escapeRegex(term), 'i');

    return this.model
      .find({ _id: { $in: ids }, $or: [{ name: match }, { email: match }] })
      .sort({ name: 1 })
      .limit(limit)
      .exec();
  }

  findByEmailWithPassword(email: string): Promise<UserDocument | null> {
    return this.model.findOne({ email }).select('+passwordHash').exec();
  }

  findById(id: string | Types.ObjectId): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return Promise.resolve(null);
    }
    return this.model.findById(id).exec();
  }

  async getById(id: string | Types.ObjectId): Promise<UserDocument> {
    const user = await this.findById(id);

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' });
    }

    return user;
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<UserDocument> {
    const user = await this.getById(id);

    // Lido antes do Object.assign: depois dele o subdocumento já é o do corpo.
    const topics = topicsOf(user.whatsappAlerts);

    // The DTO instance carries every optional field, so the unset ones must not overwrite.
    Object.assign(
      user,
      Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined)),
    );

    // An empty avatarUrl removes the picture: the initials take over again.
    if (dto.avatarUrl === '') {
      user.avatarUrl = undefined;
    }

    // O número vai para o banco só com dígitos: é assim que o provedor o recebe
    // e é assim que o anti-laço do webhook o compara.
    if (dto.whatsappAlertPhone !== undefined) {
      user.whatsappAlertPhone = digitsOf(dto.whatsappAlertPhone);
    }

    // Só os toggles presentes no corpo mudam; o resto fica como estava.
    if (dto.whatsappAlerts) {
      user.whatsappAlerts = {
        ...topics,
        ...Object.fromEntries(
          Object.entries(dto.whatsappAlerts).filter(([, value]) => value !== undefined),
        ),
      };
    }

    forgetCachedUser(id);

    return user.save();
  }

  /** Validates the current password and stores the new hash. */
  async changePassword(id: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.model.findById(id).select('+passwordHash').exec();

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' });
    }

    if (!(await this.verifyPassword(user.passwordHash, currentPassword))) {
      throw new BadRequestException({
        code: 'INVALID_PASSWORD',
        message: 'Senha atual incorreta.',
      });
    }

    user.passwordHash = await this.hashPassword(newPassword);
    await user.save();
    forgetCachedUser(id);
  }

  async registerLogin(user: UserDocument): Promise<UserDocument> {
    user.lastLoginAt = new Date();
    return user.save();
  }

  /**
   * Parâmetros do argon2id no mínimo recomendado pela OWASP (m=19 MiB, t=2,
   * p=1). O padrão da lib (m=64 MiB, t=3, p=4) custa várias centenas de ms de
   * CPU por login sem ganho prático de segurança aqui. Hash antigo continua
   * sendo verificado: os parâmetros vão dentro do próprio hash.
   */
  async hashPassword(password: string): Promise<string> {
    const argon2 = await argon2Lib();

    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string | undefined, password: string): Promise<boolean> {
    if (!hash) {
      return false;
    }

    try {
      const argon2 = await argon2Lib();

      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }
}
