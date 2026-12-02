export type DetectedAgent = {
  id: string
  name: string
} & (
  | { installed: true; version: string | null }
  | { installed: false; version: null }
)

export type Detection = {
  agents: DetectedAgent[]
}
