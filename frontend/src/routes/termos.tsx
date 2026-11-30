import { createFileRoute } from '@tanstack/react-router';
import { LegalPage, type LegalSection } from '@/features/legal/components/legal-page';

const CONTACT = 'contato@azuosdev.com.br';

const sections: LegalSection[] = [
  {
    title: 'Aceite',
    paragraphs: [
      'Ao criar uma conta ou usar o Azuos Env, você concorda com estes Termos de Serviço e com a Política de Privacidade. Se não concordar, não use o sistema.',
    ],
  },
  {
    title: 'O que é o serviço',
    paragraphs: [
      'O Azuos Env é um sistema de gestão de trabalho mantido pela Azuos Dev. Ele organiza espaços, pastas, listas, tarefas, metas, documentos, registros de tempo, painéis e integrações como agenda e mensageria, para equipes convidadas a um workspace.',
    ],
  },
  {
    title: 'Conta e acesso',
    items: [
      'Você é responsável pelos dados informados no cadastro e por mantê-los atualizados.',
      'A senha e o acesso são pessoais e intransferíveis; avise-nos logo se suspeitar de uso indevido.',
      'O administrador do workspace define os papéis e as permissões de cada membro e pode remover acessos.',
      'O acesso é destinado a maiores de 18 anos, no contexto profissional de quem foi convidado.',
    ],
  },
  {
    title: 'Uso aceitável',
    paragraphs: ['Ao usar o Azuos Env, você se compromete a não:'],
    items: [
      'Violar a lei, direitos de terceiros ou a privacidade de outras pessoas.',
      'Enviar conteúdo ilícito, ofensivo, malicioso ou que você não tenha o direito de armazenar.',
      'Tentar burlar autenticação, permissões, limites de uso ou medidas de segurança.',
      'Automatizar acessos de forma a degradar o serviço ou extrair dados em massa sem autorização.',
    ],
  },
  {
    title: 'Conteúdo e propriedade',
    paragraphs: [
      'O conteúdo que você cria no sistema continua sendo seu ou da sua organização. Você nos concede apenas a licença necessária para hospedar, processar, exibir e fazer backup desse conteúdo para prestar o serviço.',
      'O software, a marca, o design e a documentação do Azuos Env pertencem à Azuos Dev e não são licenciados por estes Termos.',
    ],
  },
  {
    title: 'Integrações de terceiros',
    paragraphs: [
      'Recursos opcionais podem conectar serviços de terceiros, como o Google Agenda ou provedores de mensageria. Essas conexões dependem da sua autorização, seguem os termos do respectivo provedor e podem ser desfeitas a qualquer momento nas Configurações. Não respondemos por indisponibilidade ou mudanças nesses serviços externos.',
    ],
  },
  {
    title: 'Disponibilidade e mudanças',
    paragraphs: [
      'Buscamos manter o serviço disponível e seguro, mas ele é fornecido no estado em que se encontra, sem garantia de operação ininterrupta. Podemos alterar, suspender ou descontinuar recursos, avisando com antecedência razoável quando a mudança for relevante.',
    ],
  },
  {
    title: 'Limitação de responsabilidade',
    paragraphs: [
      'Na máxima extensão permitida pela lei, a Azuos Dev não responde por danos indiretos, lucros cessantes ou perda de dados decorrentes do uso ou da impossibilidade de uso do serviço. Mantenha cópias próprias do que for crítico para o seu negócio.',
    ],
  },
  {
    title: 'Encerramento',
    paragraphs: [
      'Você pode encerrar sua conta a qualquer momento. Podemos suspender ou encerrar acessos que violem estes Termos ou coloquem o serviço em risco. Encerrado o acesso, os dados seguem o prazo de retenção descrito na Política de Privacidade.',
    ],
  },
  {
    title: 'Alterações destes Termos',
    paragraphs: [
      'Estes Termos podem ser atualizados. A data da última revisão fica indicada no topo da página e continuar usando o sistema após a mudança significa aceitá-la.',
    ],
  },
  {
    title: 'Lei aplicável e contato',
    paragraphs: [
      `Estes Termos são regidos pela lei brasileira, eleito o foro da comarca da sede da Azuos Dev. Dúvidas podem ser enviadas para ${CONTACT}.`,
    ],
  },
];

function TermosPage() {
  return (
    <LegalPage
      title="Termos de Serviço"
      summary="As regras de uso do Azuos Env: o que o sistema oferece, o que esperamos de você e os limites de responsabilidade."
      updatedAt="30 de novembro de 2026"
      sections={sections}
    />
  );
}

export const Route = createFileRoute('/termos')({ component: TermosPage });
