Status: ready-for-agent

# Spec: Agent Playbook (MVP)

## Problem Statement

Um desenvolvedor que usa vários agentes de IA (Claude Code, Codex, OpenCode) quer que seu orquestrador delegue cada tipo de trabalho para o agente, modelo e esforço mais adequado — um modelo forte para arquitetura, um operador principal em esforço médio, um modelo barato para tarefas triviais, um modelo gratuito para escrever testes unitários já especificados. Hoje isso exige escrever à mão instruções para o orquestrador, lembrar os nomes de modelos, as flags de cada CLI e repetir tudo a cada projeto. Não há como ver de forma visual quais modelos estão disponíveis na máquina, comparar estratégias de custo e desempenho, nem manter essa estratégia pessoal sem impor nada ao time: desenvolvedores do mesmo repositório têm agentes diferentes e preferências diferentes.

## Solution

Um app local (`npx agent-playbook`) com interface web que:

- detecta os agentes instalados na máquina e os modelos que cada um oferece;
- sugere três presets (Econômico, Balanceado, Agressivo) a partir dos agentes disponíveis;
- permite customizar um playbook visualmente: papéis com descrição de "quando usar" e uma atribuição (agente, modelo, esforço) para cada um;
- salva um playbook global do desenvolvedor e, opcionalmente, um playbook do projeto que adiciona, substitui ou desativa papéis do global;
- gera instruções em markdown, com o comando exato de delegação de cada papel, que o orquestrador do desenvolvedor lê automaticamente através de um bloco estável instalado no arquivo de instruções global de cada orquestrador.

Nada do que é pessoal vai para o repositório compartilhado: o playbook do projeto fica em `.playbook/`, excluído via `.git/info/exclude`. O app não orquestra nada (ADR-0001); quem executa as delegações é o orquestrador que o desenvolvedor já usa.

## User Stories

### Abertura e navegação

1. As a developer, I want to run `npx agent-playbook` inside a git repository, so that the editor opens directly on that project.
2. As a developer, I want to run `npx agent-playbook` outside any git repository, so that I can edit my playbook global.
3. As a developer, I want the app to open my browser automatically at the local address, so that I don't have to copy URLs.
4. As a developer, I want a list of recent projects in the UI, so that I can switch between projects without returning to the terminal.
5. As a developer, I want to switch between the playbook global and the playbook do projeto in the UI, so that I can see and edit both levels.
6. As a developer, I want the app to work offline, so that I can configure playbooks without network access.

### Detecção de agentes

7. As a developer, I want the app to detect which agentes (Claude Code, Codex, OpenCode) are installed, so that suggestions use only what I actually have.
8. As a developer, I want detection to confirm each agente actually runs, so that a broken shim on my PATH is not reported as installed.
9. As a developer, I want to see the version of each detected agente, so that I know what the app found.
10. As a developer, I want to see the modelos available for each agente, so that I know my options.
11. As a developer, I want modelos discovered live from an agente (e.g. listed by OpenCode or cached by Codex) to appear even if the catálogo doesn't know them, so that new modelos are not hidden.
12. As a developer, I want modelos sem classificação to be clearly highlighted, so that I know they need my input.
13. As a developer, I want to classify a modelo sem classificação with a cost tier and a capability tier, so that presets can start using it.
14. As a developer, I want my classifications to persist across sessions and projects, so that I classify each modelo only once.
15. As a developer, I want to see which esforços each modelo supports, so that I only choose valid combinations.
16. As a developer, I want to re-run detection on demand, so that I can pick up an agente I just installed.

### Presets

17. As a developer opening a project with no playbook, I want to see the three presets side by side, so that I can compare strategies before choosing.
18. As a developer, I want the Econômico preset to pick the cheapest available modelo that meets each papel's capability need, so that I save tokens.
19. As a developer, I want the Balanceado preset to pick the best cost-benefit modelo for each papel, so that I get a sensible default.
20. As a developer, I want the Agressivo preset to pick the strongest available modelo for each papel, so that I maximize quality when cost is not a concern.
21. As a developer, I want each preset to show a relative cost/capability indicator, so that I can compare them at a glance without misleading price estimates.
22. As a developer, I want presets to be generated deterministically, so that the same machine always gets the same suggestions.
23. As a developer with only one agente installed, I want presets to still fill every papel using that agente's modelos, so that I get a usable playbook.
24. As a developer, I want papéis that no available modelo can satisfy to be left without atribuição in a preset, so that the orquestrador handles them itself.
25. As a developer, I want presets to ignore modelos sem classificação, so that suggestions are based only on known data.
26. As a developer, I want to start from a preset and then customize it, so that I don't build a playbook from scratch.

### Edição do playbook

27. As a developer, I want the playbook shown as a list of papel cards, so that I can understand the whole strategy visually.
28. As a developer, I want each card to show the papel's name, its "quando usar" description, and its atribuição, so that each decision is explicit.
29. As a developer, I want to choose the agente of an atribuição from the detected agentes, so that I only pick installed tools.
30. As a developer, I want the modelo selector to show only modelos of the chosen agente, so that I can't create impossible combinations.
31. As a developer, I want the esforço selector to show only esforços supported by the chosen modelo, so that I can't pick an invalid esforço.
32. As a developer, I want to edit a papel's "quando usar" description, so that the orquestrador applies it the way I mean.
33. As a developer, I want to rename a papel, so that the vocabulary matches my own.
34. As a developer, I want to remove a papel, so that the playbook has only the situations I care about.
35. As a developer, I want to create a new papel with my own name and "quando usar", so that I can cover situations the app didn't foresee.
36. As a developer, I want the app to ship with papéis padrão (Arquiteto, Operador principal, Operador pesado, Operador econômico, Auxiliar, Design System, UI/UX, Telas a partir de design pronto, Testes unitários com cenários descritos) with "quando usar" already written, so that I start with a good structure.
37. As a developer, I want variações of the same work at a different esforço to be separate papéis (e.g. Operador principal vs Operador pesado), so that each atribuição stays simple.
38. As a developer, I want to assign a papel to the same agente as my orquestrador, so that the orquestrador can do that work through its own native subagents.
39. As a developer, I want a live preview of the generated markdown, so that I see exactly what the orquestrador will read.
40. As a developer, I want to save the playbook explicitly, so that I control when files change.
41. As a developer, I want invalid edits (e.g. an empty papel name, duplicate names) rejected with a clear message, so that I never save a broken playbook.

### Playbook global e playbook do projeto

42. As a developer saving my first playbook, I want it to become my playbook global, so that it applies to all my projects by default.
43. As a developer, I want a project to use my playbook global when it has no playbook do projeto, so that I don't configure every repo.
44. As a developer, I want a playbook do projeto to be created only when I change something relative to the global, so that projects don't carry redundant copies.
45. As a developer, I want to add a papel that exists only in one project, so that project-specific work (e.g. a specific design system) is covered.
46. As a developer, I want to substitute a papel of the global in one project, so that I can use a different atribuição or "quando usar" there.
47. As a developer, I want to desativar a papel of the global in one project, so that irrelevant papéis (e.g. UI/UX in a backend-only repo) are not offered.
48. As a developer, I want each papel in project scope to show whether it is herdado, substituído, or desativado, so that I understand where each value comes from.
49. As a developer, I want to revert a substituído or desativado papel back to herdado, so that I can undo project-specific changes.
50. As a developer, I want changes to my playbook global to automatically reach every project that inherits those papéis, so that I maintain my strategy in one place.

### Privacidade no repositório

51. As a developer, I want the playbook do projeto stored in `.playbook/` inside the repo, so that it lives next to the project.
52. As a developer, I want `.playbook/` excluded via `.git/info/exclude`, so that my personal playbook is never committed and I don't have to change the team's `.gitignore`.
53. As a developer, I want the app to re-apply the exclusion every time it opens a project, so that a fresh clone stays protected.
54. As a developer, I want the exclusion added only once, so that `.git/info/exclude` doesn't accumulate duplicate lines.
55. As a team member, I want my teammates' playbooks to never appear in the repo, so that each developer keeps their own strategy.

### Ligação com o orquestrador

56. As a developer, I want the app to install a stable block in the global instruction file of each detected orquestrador (Claude Code, Codex, OpenCode), so that the orquestrador reads my playbook in every project automatically.
57. As a developer, I want that block to point to `.playbook/playbook.md` when present and otherwise to the global playbook markdown, so that project overrides take effect without any per-project setup.
58. As a developer, I want to see a diff and confirm explicitly before the app changes any file outside the repo, so that nothing personal changes without my consent.
59. As a developer, I want the block delimited by markers, so that the app can update or remove it without touching the rest of my instruction file.
60. As a developer, I want installing the block twice to have no effect, so that re-running the app is safe.
61. As a developer, I want to remove the block from an orquestrador through the app, so that I can stop using the playbook cleanly.
62. As a developer, I want the app to never write per-project instruction files like `CLAUDE.local.md` or `AGENTS.override.md`, so that the team's `AGENTS.md` is never shadowed (ADR-0002).
63. As a developer, I want the block's status (installed / missing / outdated) shown per orquestrador, so that I know where the playbook is active.

### Markdown gerado

64. As an orquestrador, I want the generated markdown in English, so that I follow instructions consistently.
65. As an orquestrador, I want each papel listed with its "quando usar", so that I can decide which papel a piece of work belongs to.
66. As an orquestrador, I want the exact delegation command for each atribuição (e.g. `codex exec` with modelo and esforço, `opencode run` with modelo, `claude -p` with modelo and esforço) to run without sandboxing or confirmations, so that I don't have to guess CLI flags or depend on developer interaction.
67. As an orquestrador, I want to be told to use my native subagents when an atribuição points to my own agente, so that I don't spawn a redundant external process.
68. As an orquestrador, I want a rule to delegate one task at a time in the same working directory, so that parallel delegations don't conflict.
69. As an orquestrador, I want a rule that if a delegation fails I do the work myself and tell the developer which papel failed, so that work is never silently dropped.
70. As an orquestrador, I want papéis without atribuição to be marked as "do it yourself", so that I know nothing is configured for them.
71. As a developer, I want papel names and "quando usar" kept in the language I wrote them in, so that my wording is preserved.
72. As a developer, I want the markdown regenerated on every save, so that it never drifts from the YAML source of truth.

### Validação

73. As a developer, I want the app to flag atribuições inválidas (agente not detected or modelo not in the catálogo) when opening a playbook, so that I fix them before the orquestrador fails.
74. As a developer, I want the markdown to still be generated with atribuições inválidas marked, so that the rest of the playbook keeps working.
75. As a developer, I want a playbook file that fails schema validation reported clearly instead of crashing the app, so that I can repair it.

### Interface

76. As a Brazilian developer, I want the UI in pt-BR, so that it's comfortable to use.
77. As a future maintainer, I want UI strings externalized, so that English can be added later.

## Implementation Decisions

- **Shape**: a single npm package exposing an `agent-playbook` binary. The binary starts a small Node HTTP server (Hono or Fastify) on localhost and opens the browser. The server also serves a React + Vite single-page UI bundled in the same package. TypeScript throughout.
- **Composition root with injected environment**: the server is built by a factory that receives three dependencies: the home directory, the current working directory, and a command runner (executes a CLI and returns exit code/stdout/stderr). The real binary wires the real ones; tests wire fakes. This is the only seam.
- **Modules** (deep modules behind the HTTP API):
  - **Agent adapters** — one per agente (Claude Code, Codex, OpenCode), sharing one interface: detect (run the CLI to confirm it works, report version), list modelos live where supported (OpenCode lists models; Codex exposes a local models cache; Claude Code relies on the catálogo), build the delegation command for an atribuição, and locate the agente's global instruction file. Adding an agente later means adding an adapter.
  - **Catálogo** — curated data embedded in the app: per agente, modelos with cost tier, capability tier, and supported esforços. Merged with live listings; unknown modelos become modelos sem classificação. Developer classifications are stored with the global data and override nothing curated.
  - **Preset generator** — pure function from (available modelos with tiers, papéis padrão with required capability) to the three presets, using deterministic rules (cheapest that meets the requirement / best cost-benefit / strongest).
  - **Playbook store** — reads/writes the playbook global and the playbook do projeto as YAML validated by Zod schemas; resolves the effective playbook by applying the project's per-papel operations (add, substitute, disable) over the global. No field-level merge.
  - **Validator** — checks a playbook against detected agentes and the catálogo, producing atribuições inválidas.
  - **Markdown renderer** — pure function from effective playbook + adapters to the English instruction markdown, including fixed rules (one delegation at a time; on failure do it yourself and report; papéis without atribuição are handled by the orquestrador; native subagents when the atribuição targets the orquestrador's own agente).
  - **Orchestrator binding** — installs/updates/removes the marked block in each orquestrador's global instruction file; computes a diff for confirmation; idempotent.
  - **Git exclude** — ensures `.playbook/` is listed once in `.git/info/exclude` of the project.
  - **Recent projects** — list stored in the global data directory.
- **Storage layout**: global data under `~/.config/agent-playbook/` (playbook global YAML, its generated markdown, model classifications, recent projects). Project data under `.playbook/` in the repo (playbook do projeto YAML and the generated effective markdown `.playbook/playbook.md`).
- **Playbook schema (conceptual)**: a playbook is a list of papéis; a papel has a stable id, name, "quando usar", and an optional atribuição `{ agente, modelo, esforço }` — exactly one each. A playbook do projeto is a list of operations keyed by papel id: `add` (full papel), `substitute` (full papel replacing the global one), `disable`.
- **First save rule**: if no playbook global exists, the first save creates it; a playbook do projeto is created only when the project diverges from the global.
- **Binding block**: delimited by `<!-- agent-playbook:start -->` / `<!-- agent-playbook:end -->`; content is stable and instructs the orquestrador to follow `.playbook/playbook.md` in the current project if present, otherwise the global markdown. Writes outside the repo (instruction files and `.git/info/exclude`) only happen after an explicit confirm API call that follows a diff preview call.
- **HTTP API** (resource-level, exact routes decided during implementation): context (mode: project or global, project path), detection (agentes, modelos, classification status; re-run), classifications (set tiers for a modelo), presets (three generated playbooks), playbook (get effective playbook with herdado/substituído/desativado markers and atribuições inválidas; save global; save project operations), markdown preview, binding (status per orquestrador; diff preview; confirm install/remove), recent projects.
- **Language**: UI in pt-BR with externalized strings; generated markdown in English; user-authored names and descriptions untouched.
- **Startup**: if cwd is inside a git repository, open in project mode for its root and re-apply the git exclude; otherwise open in global mode.

## Testing Decisions

- **One seam: the HTTP API** of the server, built in-memory by the factory with a temporary home directory, a temporary git repository as cwd, and a fake command runner scripted per scenario (e.g. "only Claude Code installed", "copilot shim fails", "OpenCode lists an unknown modelo").
- **Good tests assert external behavior only**: HTTP responses and the contents of files on disk (YAML, generated markdown, instruction files, `.git/info/exclude`). No assertions on internal module calls or private structures.
- **Coverage through the seam**: detection and shim rejection; catálogo merge and modelos sem classificação; classification persistence; preset determinism and the three strategies; single-agente machines; papéis left unassigned; first save becomes global; project add/substitute/disable and revert; effective playbook markers; atribuições inválidas; schema error reporting; markdown content per adapter (exact delegation commands, fixed rules, native-subagent case); binding install idempotency, update between markers, removal, and that nothing outside the repo is written without confirmation; git exclude idempotency; no per-project instruction files ever written.
- **UI**: no automated tests in the MVP.
- **Prior art**: none — the repository is empty; these tests establish the pattern.

## Out of Scope

- The app orchestrating or executing delegations itself (ADR-0001).
- A shared/committed team layer (e.g. team-defined papéis without atribuições).
- An MCP server for orquestradores to query the playbook.
- Fallback chains within an atribuição.
- Presets that read the project's code (e.g. dropping UI papéis for backend-only repos).
- A remotely updatable catálogo.
- Parallel delegations using worktrees (e.g. via Orca).
- Agentes beyond Claude Code, Codex, and OpenCode (Gemini CLI, Copilot, etc.).
- A "test delegation" action that actually invokes models.
- Price estimates in currency.
- English UI (only prepared for it).
- Desktop packaging (Electron/Tauri).

## Further Notes

- Vocabulary follows `GLOSSARY.md`; decisions follow ADR-0001 (app authors, does not orchestrate), ADR-0002 (binding via global instruction files), ADR-0003 (`.git/info/exclude`).
- Verified on the developer's machine: Claude Code accepts `-p`, `--model`, `--effort`; Codex accepts `exec`, `-m`, and `-c model_reasoning_effort=…` and keeps a local models cache; OpenCode accepts `run -m provider/model#variant` and lists models via `opencode models`. Codex's `AGENTS.override.md` replaces (not augments) `AGENTS.md` at the same level, which motivated ADR-0002.
- The global instruction file locations for each orquestrador (especially OpenCode's) should be verified by the adapter implementer against the installed versions.
