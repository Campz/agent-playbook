import { z } from 'zod'
import { agentIds } from './detection.js'

const assignmentSchema = z.strictObject({
  agentId: z.enum(agentIds, 'Selecione um agente válido.'),
  modelId: z.string('Selecione um modelo.').refine((id) => id.trim().length > 0, 'Selecione um modelo.'),
  effort: z.string('Selecione um esforço.').optional(),
}, 'A atribuição deve ter um agente, um modelo e, quando aplicável, um esforço.').superRefine((assignment, context) => {
  if (assignment.agentId === 'opencode') {
    if (assignment.effort !== undefined) {
      context.addIssue({ code: 'custom', path: ['effort'], message: 'O OpenCode não aceita esforço.' })
    }
  } else if (!assignment.effort?.trim()) {
    context.addIssue({ code: 'custom', path: ['effort'], message: 'Selecione um esforço.' })
  }
})

export const roleSchema = z.strictObject({
  id: z.string('O papel precisa de um identificador.').refine((id) => id.trim().length > 0, 'O identificador do papel não pode ficar vazio.'),
  name: z.string('Informe o nome do papel.').refine((name) => name.trim().length > 0, 'O nome do papel não pode ficar vazio.'),
  whenToUse: z.string('O campo “Quando usar” deve ser um texto.'),
  assignment: assignmentSchema.optional(),
}, 'Cada papel deve ser um objeto com identificador, nome e descrição.')

export const playbookSchema = z.array(roleSchema, 'O playbook deve ser uma lista de papéis.').superRefine((roles, context) => {
  const names = new Set<string>()
  const ids = new Set<string>()
  roles.forEach(({ id, name }, index) => {
    const comparableName = name.trim().normalize('NFC').toLocaleLowerCase('pt-BR')
    if (comparableName && names.has(comparableName)) {
      context.addIssue({ code: 'custom', path: [index, 'name'], message: `Nome de papel duplicado: “${name}”.` })
    }
    if (ids.has(id)) {
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Identificador de papel duplicado.' })
    }
    names.add(comparableName)
    ids.add(id)
  })
})

export function playbookIssues(error: z.ZodError): PlaybookIssue[] {
  return error.issues.map((issue) => ({
    roleIndex: typeof issue.path[0] === 'number' ? issue.path[0] : undefined,
    message: issue.code === 'unrecognized_keys'
      ? `Campos não reconhecidos: ${issue.keys.join(', ')}.`
      : issue.message,
  }))
}

export type Playbook = z.infer<typeof playbookSchema>
export type Role = Playbook[number]

export type PlaybookIssue = {
  roleIndex?: number
  message: string
}

export type PlaybookError = {
  error: 'invalid_playbook' | 'invalid_playbook_file' | 'invalid_preset_file' | 'invalid_project_playbook_file'
  issues: PlaybookIssue[]
}
