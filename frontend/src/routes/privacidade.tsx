import { createFileRoute } from '@tanstack/react-router';
import { LegalPage, type LegalSection } from '@/features/legal/components/legal-page';

const CONTACT = 'contato@azuosdev.com.br';

const sections: LegalSection[] = [
  {
    title: 'Quem somos',
    paragraphs: [
      'O Azuos Env é o sistema interno de gestão de trabalho da Azuos Dev, usado para organizar espaços, listas, tarefas, metas, documentos e a agenda das equipes que recebem acesso.',
      `O responsável pelo tratamento dos dados é a Azuos Dev, que pode ser contatada pelo e-mail ${CONTACT}.`,
    ],
  },
  {
    title: 'Dados que coletamos',
    paragraphs: ['Tratamos apenas o necessário para operar a conta e o espaço de trabalho:'],
    items: [
      'Dados de cadastro: nome, e-mail, foto de perfil, fuso horário e idioma.',
      'Dados de uso do sistema: espaços, listas, tarefas, comentários, documentos, anexos, registros de tempo e preferências que você cria ou envia.',
      'Dados técnicos: endereço IP, tipo de navegador, data e hora de acesso e registros de auditoria das ações feitas no workspace.',
      'Dados de integrações que você mesmo conecta, como a agenda do Google.',
    ],
  },
  {
    title: 'Dados do Google que usamos',
    paragraphs: [
      'Ao conectar sua agenda, pedimos sua autorização para o escopo https://www.googleapis.com/auth/calendar. Com ele lemos os eventos do período sincronizado e criamos ou atualizamos no seu Google Agenda os eventos originados de tarefas do Azuos Env.',
      'Guardamos apenas os tokens de acesso e de atualização emitidos pelo Google, de forma cifrada, e os dados mínimos do evento necessários para manter as duas agendas espelhadas. Não lemos sua caixa de e-mail, seus contatos nem seus arquivos.',
      'Você pode desconectar a integração a qualquer momento nas Configurações do workspace ou revogar o acesso em myaccount.google.com/permissions. Ao desconectar, os tokens são apagados e a sincronização para.',
    ],
  },
  {
    title: 'Uso limitado dos dados do Google',
    paragraphs: [
      'O uso que o Azuos Env faz das informações recebidas das APIs do Google segue a Política de Dados do Usuário dos Serviços de API do Google, inclusive os requisitos de Uso Limitado (Limited Use).',
      'Em particular: não transferimos esses dados a terceiros, exceto quando necessário para prover o próprio recurso de agenda, por exigência legal ou para operações de segurança; não os usamos para publicidade; e nenhum ser humano lê esses dados, salvo com sua autorização expressa, para fins de segurança, para cumprir a lei ou quando os dados estiverem agregados e anonimizados.',
    ],
  },
  {
    title: 'Por que tratamos esses dados',
    items: [
      'Executar o contrato de uso do sistema: autenticar o acesso, manter o workspace e entregar os recursos contratados.',
      'Cumprir obrigações legais e regulatórias.',
      'Interesse legítimo em manter a segurança, prevenir abusos e registrar auditoria das ações.',
      'Consentimento, no caso das integrações opcionais como a agenda do Google e as notificações push.',
    ],
  },
  {
    title: 'Compartilhamento',
    paragraphs: [
      'Não vendemos dados pessoais. Os dados que você cria ficam visíveis para os demais membros do seu workspace conforme as permissões definidas pelo administrador.',
      'Compartilhamos dados apenas com fornecedores de infraestrutura necessários à operação (hospedagem, banco de dados, envio de e-mail e provedores das integrações que você conectar), sempre limitados ao que o serviço exige, e com autoridades quando houver obrigação legal.',
    ],
  },
  {
    title: 'Armazenamento e retenção',
    paragraphs: [
      'Os dados ficam armazenados em servidores de provedores de nuvem, podendo haver transferência internacional com as salvaguardas exigidas pela LGPD.',
      'Itens excluídos vão para a lixeira e são apagados em definitivo após 30 dias. Encerrada a conta ou o workspace, os dados são removidos ou anonimizados, salvo o que a lei exigir guardar.',
    ],
  },
  {
    title: 'Segurança',
    paragraphs: [
      'Adotamos criptografia em trânsito, senhas armazenadas com hash, cifragem dos tokens de integração, controle de acesso por papel dentro do workspace e registro de auditoria. Nenhum sistema é totalmente imune, mas tratamos incidentes de segurança com prioridade e comunicamos os titulares quando a lei exigir.',
    ],
  },
  {
    title: 'Seus direitos',
    paragraphs: [
      `Conforme a Lei Geral de Proteção de Dados, você pode solicitar confirmação de tratamento, acesso, correção, anonimização, portabilidade ou exclusão dos seus dados, além de revogar consentimentos. Para exercer qualquer desses direitos, escreva para ${CONTACT}; respondemos em até 15 dias.`,
    ],
  },
  {
    title: 'Cookies',
    paragraphs: [
      'Usamos apenas cookies necessários ao funcionamento: o cookie de sessão que mantém você autenticado e as preferências locais de tema e idioma. Não usamos cookies de publicidade nem de rastreamento de terceiros.',
    ],
  },
  {
    title: 'Mudanças nesta política',
    paragraphs: [
      'Podemos atualizar esta política para refletir mudanças no sistema ou na legislação. A data da última revisão fica indicada no topo da página e alterações relevantes são avisadas dentro do sistema.',
    ],
  },
];

function PrivacidadePage() {
  return (
    <LegalPage
      title="Política de Privacidade"
      summary="Como o Azuos Env coleta, usa, compartilha e protege os dados de quem usa o sistema."
      updatedAt="30 de novembro de 2026"
      sections={sections}
    />
  );
}

export const Route = createFileRoute('/privacidade')({ component: PrivacidadePage });
