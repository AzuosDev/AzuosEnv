import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandMark } from '@/features/auth/components/auth-glass-layout';

export interface LegalSection {
  /** Título da seção, usado como âncora visual do documento. */
  title: string;
  /** Parágrafos corridos da seção. */
  paragraphs?: ReactNode[];
  /** Itens de lista, quando a seção enumera dados ou obrigações. */
  items?: ReactNode[];
}

export interface LegalPageProps {
  title: string;
  summary: string;
  /** Data da última revisão, já formatada em pt-BR. */
  updatedAt: string;
  sections: LegalSection[];
}

/**
 * Casca das páginas públicas de documento legal (privacidade e termos). Vive
 * fora do grupo _public porque precisa abrir com ou sem sessão: é o endereço
 * que o Google e outros parceiros consultam.
 */
export function LegalPage({ title, summary, updatedAt, sections }: LegalPageProps) {
  return (
    <div className="auth-scene stage">
      <div className="dot-grid absolute inset-0 opacity-35" aria-hidden="true" />

      <div
        className="auth-glow auth-glow-accent left-[6%] top-[8%] h-[460px] w-[460px]"
        aria-hidden="true"
      />
      <div className="auth-glow auth-glow-scene right-[4%] top-[4%] h-60 w-60" aria-hidden="true" />

      <header className="relative z-[3] mx-auto flex w-full max-w-[860px] items-center justify-between gap-4 px-4 py-[22px] sm:px-6 sm:py-7">
        <BrandMark />
        <ThemeToggle className="gbtn" touch />
      </header>

      <main className="relative z-[1] mx-auto w-full max-w-[860px] px-3.5 pb-14 pt-2 sm:px-6 sm:pb-20">
        <article className="glass glass-blur w-full rounded-3xl p-[28px_20px] sm:rounded-[28px] sm:p-[44px_40px]">
          <h1 className="m-0 text-[30px] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-[38px]">
            {title}
          </h1>
          <span aria-hidden="true" className="mt-3.5 block h-[3px] w-16 rounded-full bg-accent" />
          <p className="mb-0 mt-5 text-[16px] leading-relaxed text-body">{summary}</p>
          <p className="mb-0 mt-2 text-[13.5px] text-muted">Última atualização: {updatedAt}</p>

          <div className="mt-9 flex flex-col gap-8">
            {sections.map((section) => (
              <section key={section.title} className="flex flex-col gap-3">
                <h2 className="m-0 text-[19px] font-semibold tracking-[-0.015em] text-ink">
                  {section.title}
                </h2>

                {section.paragraphs?.map((paragraph, index) => (
                  <p
                    key={index}
                    className="m-0 text-[15px] leading-relaxed text-body [overflow-wrap:anywhere]"
                  >
                    {paragraph}
                  </p>
                ))}

                {section.items ? (
                  <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-relaxed text-body">
                    {section.items.map((item, index) => (
                      <li key={index} className="[overflow-wrap:anywhere]">
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>

          <footer className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-6 text-[14px]">
            <Link to="/privacidade" className="text-body no-underline hover:text-ink">
              Política de Privacidade
            </Link>
            <Link to="/termos" className="text-body no-underline hover:text-ink">
              Termos de Serviço
            </Link>
            <Link to="/login" className="text-body no-underline hover:text-ink">
              Entrar
            </Link>
          </footer>
        </article>
      </main>
    </div>
  );
}
