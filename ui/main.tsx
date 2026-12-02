import { createRoot } from 'react-dom/client'
import type { AppContext } from '../src/context.js'
import { strings } from './strings.js'
import './style.css'

type ViewState = AppContext | { mode: 'loading' } | { mode: 'error' }

async function loadContext(): Promise<AppContext> {
  const response = await fetch('/api/context')
  if (!response.ok) {
    throw new Error(strings.error)
  }
  return response.json()
}

function App({ context }: { context: ViewState }) {
  return (
    <main>
      <h1>{strings.title}</h1>
      <section aria-live="polite">
        {context.mode === 'loading' && <p>{strings.loading}</p>}
        {context.mode === 'error' && <p>{strings.error}</p>}
        {context.mode === 'global' && <h2>{strings.globalMode}</h2>}
        {context.mode === 'project' && (
          <>
            <h2>{strings.projectMode}</h2>
            <dl>
              <dt>{strings.repositoryRoot}</dt>
              <dd>
                <code>{context.projectPath}</code>
              </dd>
            </dl>
          </>
        )}
      </section>
    </main>
  )
}

document.title = strings.title
const root = createRoot(document.getElementById('root')!)
root.render(<App context={{ mode: 'loading' }} />)
void loadContext().then(
  (context) => root.render(<App context={context} />),
  () => root.render(<App context={{ mode: 'error' }} />),
)
