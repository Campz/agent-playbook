import type { Classification } from '../models.js'

export const defaultRoles: readonly {
  id: string
  name: string
  whenToUse: string
  requiredCapability: Classification['capabilityTier']
  preferredEffort?: string
  allowFreeInBalanced?: boolean
}[] = [
  {
    id: 'arquiteto',
    name: 'Arquiteto',
    whenToUse: 'Use para decisões de arquitetura que afetam vários módulos ou são difíceis de reverter. Peça que compare as alternativas, explicite os trade-offs e proponha um plano de implementação.',
    requiredCapability: 5,
  },
  {
    id: 'operador-principal',
    name: 'Operador principal',
    whenToUse: 'Use para implementar funcionalidades e corrigir falhas de complexidade moderada. O trabalho inclui entender o código relacionado, fazer a alteração e verificar o comportamento esperado.',
    requiredCapability: 4,
    allowFreeInBalanced: false,
  },
  {
    id: 'operador-pesado',
    name: 'Operador pesado',
    whenToUse: 'Use para executar mudanças que atravessam vários módulos, como migrações e refatorações, ou investigar falhas difíceis de reproduzir. Peça verificações específicas para as áreas afetadas.',
    requiredCapability: 4,
    preferredEffort: 'high',
  },
  {
    id: 'operador-economico',
    name: 'Operador econômico',
    whenToUse: 'Use para mudanças pequenas e previsíveis, como atualizar textos, ajustar uma configuração ou aplicar uma correção mecânica com critérios claros.',
    requiredCapability: 3,
    preferredEffort: 'low',
  },
  {
    id: 'auxiliar',
    name: 'Auxiliar',
    whenToUse: 'Use para apoiar outra tarefa com um levantamento pontual. Por exemplo, localizar usos de uma função, reunir informações de arquivos ou resumir o resultado de verificações.',
    requiredCapability: 1,
  },
  {
    id: 'design-system',
    name: 'Design System',
    whenToUse: 'Use para definir ou evoluir componentes reutilizáveis, tokens e padrões de interface. Considere os estados de cada componente, a acessibilidade e a consistência entre telas.',
    requiredCapability: 4,
  },
  {
    id: 'ui-ux',
    name: 'UI/UX',
    whenToUse: 'Use para desenhar ou revisar fluxos de interação a partir das necessidades do usuário. Defina a hierarquia da informação e considere estados vazios, erros e acessibilidade.',
    requiredCapability: 5,
  },
  {
    id: 'telas-a-partir-de-design-pronto',
    name: 'Telas a partir de design pronto',
    whenToUse: 'Use quando o fluxo e o visual já estiverem definidos. Implemente a tela com os componentes existentes e confira a fidelidade ao design, os estados de interação e a adaptação a diferentes larguras.',
    requiredCapability: 3,
  },
  {
    id: 'testes-unitarios-com-cenarios-descritos',
    name: 'Testes unitários com cenários descritos',
    whenToUse: 'Use quando os cenários de teste já especificarem as entradas e os resultados esperados. Traduza os casos em testes unitários seguindo as convenções do projeto e execute a suíte relevante.',
    requiredCapability: 1,
  },
]
