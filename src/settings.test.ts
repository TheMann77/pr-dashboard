import { afterEach, describe, expect, it, vi } from 'vitest'
import { config } from './config'
import { applySettings, loadSettings, saveSettings } from './settings'

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('settings', () => {
  it('defaults to the built-in people when nothing is saved or the saved value is corrupt', () => {
    stubStorage()
    expect(loadSettings()).toEqual({ people: config.people, ignoredUsers: config.ignoredUsers, prefs: { splitFollowsRatio: true } })
    stubStorage({ 'pr-dashboard.settings.v1': '{not json' })
    expect(loadSettings().people).toEqual(config.people)
  })

  it('round-trips saved settings, including an emptied list', () => {
    stubStorage()
    saveSettings({ people: { alice: 'team' }, ignoredUsers: [], prefs: { splitFollowsRatio: false } })
    expect(loadSettings()).toEqual({ people: { alice: 'team' }, ignoredUsers: [], prefs: { splitFollowsRatio: false } })
  })

  it('fills in preferences missing from older saved settings', () => {
    stubStorage({ 'pr-dashboard.settings.v1': JSON.stringify({ people: {}, ignoredUsers: [] }) })
    expect(loadSettings().prefs).toEqual({ splitFollowsRatio: true })
  })

  it('overrides only people and ignored users', () => {
    const cfg = applySettings(config, { people: { bob: 'nonDev' }, ignoredUsers: ['carol'], prefs: { splitFollowsRatio: true } })
    expect(cfg).toEqual({ ...config, people: { bob: 'nonDev' }, ignoredUsers: ['carol'] })
  })
})
