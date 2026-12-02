import { useEffect, useState } from 'react'
import { capabilityTiers, costTiers } from '../src/models.js'
import type { Playbook } from '../src/playbook.js'
import type { Preset } from '../src/presets.js'
import { strings } from './strings.js'

const formatScore = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

function Score({ label, value, min, max }: { label: string; value: number; min: number; max: number }) {
  return (
    <p className="preset-score">
      <label>
        {label} · {formatScore.format(value)}/{max}
        <meter min={min} max={max} value={value} />
      </label>
    </p>
  )
}

export function PresetPicker({ onSelect, onBack }: {
  onSelect: (playbook: Playbook) => void
  onBack?: () => void
}) {
  const [presets, setPresets] = useState<Preset[] | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch('/api/presets', { signal: controller.signal })
      if (!response.ok) throw new Error(strings.presetsError)
      setPresets(await response.json())
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [attempt])

  return (
    <section className="preset-picker" aria-labelledby="preset-picker-title">
      <h2 id="preset-picker-title">{strings.presets}</h2>
      {onBack && <button type="button" onClick={onBack}>{strings.backToDetection}</button>}
      {failed ? (
        <>
          <p role="alert">{strings.presetsError}</p>
          <button type="button" onClick={() => {
            setFailed(false)
            setAttempt(attempt + 1)
          }}>{strings.retryPresets}</button>
        </>
      ) : !presets && <p role="status">{strings.loadingPresets}</p>}
      {presets && (
        <>
          <p>{strings.presetIndicatorHelp}</p>
          <div className="preset-grid">
            {presets.map(({ id, playbook, indicator }) => (
              <article className="preset-card" key={id}>
                <h3>{strings.presetNames[id]}</h3>
                {indicator ? (
                  <>
                    <Score label={strings.relativeCost} value={indicator.cost} min={0} max={costTiers.length - 1} />
                    <Score label={strings.relativeCapability} value={indicator.capability} min={1} max={capabilityTiers.length} />
                  </>
                ) : <p>{strings.noPresetIndicator}</p>}
                <dl>
                  {playbook.map(({ id: roleId, name, assignment }) => (
                    <div key={roleId}>
                      <dt>{name}</dt>
                      <dd>{assignment
                        ? [strings.agentNames[assignment.agentId], assignment.modelId, assignment.effort].filter(Boolean).join(' · ')
                        : strings.noAssignment}</dd>
                    </div>
                  ))}
                </dl>
                <button type="button" aria-label={strings.selectNamedPreset(strings.presetNames[id])}
                  onClick={() => onSelect(playbook)}>{strings.selectPreset}</button>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
