import { afterEach, describe, expect, it, vi } from 'vitest'
import { config, defaultRules } from './config'
import { DEFAULT_STATUSES, loadCustomStatuses, saveCustomStatuses, upsertStatus, type CustomCard } from './customCards'
import { applySettings, defaultPrefs, defaultProject, defaultSettings, loadSettings, saveSettings, type Settings } from './settings'

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('settings', () => {
  it('defaults to the built-in config when nothing is saved or the saved value is corrupt', () => {
    stubStorage()
    expect(loadSettings()).toEqual(defaultSettings())
    expect(applySettings(config, defaultSettings())).toEqual(config)
    stubStorage({ 'pr-dashboard.settings.v1': '{not json' })
    expect(loadSettings().people).toEqual(config.people)
  })

  it('round-trips saved settings, including an emptied list', () => {
    stubStorage()
    const s: Settings = { ...defaultSettings(), people: { alice: 'team' }, ignoredUsers: [], prefs: {
        splitFollowsRatio: false,
        linkedStacks: false,
        newestFirst: true,
        copilotChats: true,
        numberMine: true,
        numberOthers: false,
        diffMine: false,
        diffOthers: true,
      },
    }
    saveSettings(s)
    expect(loadSettings()).toEqual(s)
  })

  it('fills in settings missing from older saved settings', () => {
    const limits = { ratioWindowWorkingDays: 3, thresholds: { team: { green: 1 } } }
    stubStorage({ 'pr-dashboard.settings.v1': JSON.stringify({ people: {}, ignoredUsers: [], rules: { botThreads: false }, limits }) })
    const s = loadSettings()
    expect(s.prefs).toEqual(defaultPrefs())
    expect(s.project).toEqual(defaultProject())
    expect(s.rules).toEqual({ ...defaultRules, botThreads: false })
    expect(s.limits.ratioWindowWorkingDays).toBe(3)
    expect(s.limits.inactivityDays).toEqual(config.inactivityDays)
    expect(s.limits.thresholds).toEqual({ ...config.thresholds, team: { green: 1, amber: config.thresholds.team.amber } })
  })

  it('overrides people, ignored users, rules and limits', () => {
    const s = defaultSettings()
    const cfg = applySettings(config, {
      ...s,
      people: { bob: 'nonDev' },
      ignoredUsers: ['carol'],
      rules: { ...s.rules, assignedDims: false },
      limits: { ...s.limits, ratioWindowWorkingDays: 10 },
    })
    expect(cfg).toEqual({
      ...config,
      people: { bob: 'nonDev' },
      ignoredUsers: ['carol'],
      rules: { ...defaultRules, assignedDims: false },
      ratioWindowWorkingDays: 10,
    })
  })
})

describe('custom statuses', () => {
  const pairing = { label: 'Pairing', colour: '#fb923c', emphasis: 'action' as const }
  const blocked = { label: 'Blocked', colour: '#f87171', emphasis: 'normal' as const }

  it('adds new statuses and updates ones with the same name', () => {
    expect(upsertStatus([pairing], blocked)).toEqual([pairing, blocked])
    expect(upsertStatus([pairing, blocked], { ...pairing, label: 'pairing ', colour: '#000000' })).toEqual([
      { ...pairing, label: 'pairing ', colour: '#000000' },
      blocked,
    ])
  })

  it('seeds the defaults plus statuses from existing cards until statuses have been saved, then keeps exactly what was saved', () => {
    stubStorage()
    const cards = [{ status: pairing }, { status: 'ready' }, { status: { ...pairing } }] as CustomCard[]
    expect(loadCustomStatuses(cards)).toEqual([...DEFAULT_STATUSES, pairing])
    saveCustomStatuses([pairing, blocked])
    expect(loadCustomStatuses([])).toEqual([pairing, blocked])
  })

  it('merges the defaults into statuses saved before there were defaults', () => {
    stubStorage({ 'pr-dashboard.customStatuses.v1': JSON.stringify([blocked, { ...DEFAULT_STATUSES[0], colour: '#000000' }]) })
    expect(loadCustomStatuses([])).toEqual([...DEFAULT_STATUSES, blocked])
  })
})
