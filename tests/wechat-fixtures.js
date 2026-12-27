import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

export const mini = createRequire(new URL('../wechat/miniprogram/app.js', import.meta.url))
export const readProject = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
export const now = Date.parse('2027-01-02T18:00:00+08:00')
export const hour = 3600000
export const time = offset => new Date(now + offset * hour).toISOString()
export const games = [
  { id: 'aa', name: '甲', region: 'cn', preDownloadAt: time(-1), nextVersionAt: time(12) },
  { id: 'bb', name: '乙（日服）', region: 'jp' },
  { id: 'cc', name: '丙', region: 'cn' }
]

export function event(id, gameId, from, to, properties) {
  return { id, title: '活动 ' + id, gameId, startAt: time(from), endAt: time(to), ...properties }
}

export function sample() {
  const snapshot = mini('./shared/snapshot')
  return {
    ...snapshot, order: ['cc', 'bb', 'aa'],
    feed: {
      schemaVersion: 1, generatedAt: time(-2), games: structuredClone(games), sources: [],
      events: [
        event('long-a', 'aa', -36, 56, { category: '签到', dailyCheckin: true, recurring: true, checkinTarget: 2 }),
        event('long-b', 'bb', -10, 78),
        event('soon', 'aa', -6, 24),
        event('first', 'bb', -9, 2),
        event('old', 'aa', -100, 0),
        event('future', 'bb', 8, 24),
        event('other', 'cc', -10, 1)
      ]
    }
  }
}

export function memory() {
  const values = new Map()
  return {
    getStorageSync: key => structuredClone(values.get(key)),
    setStorageSync: (key, value) => values.set(key, structuredClone(value)),
    request: ({ fail }) => fail({ errMsg: 'offline' })
  }
}

// Load the real WeChat definitions while keeping page data separate from store
// instances. Restore the host environment even when an assertion fails.
export function setupPages(t, platform = memory()) {
  const { Store } = mini('./core/store')
  const store = new Store(platform)
  const views = new Set()
  const actions = []
  const definitions = {}
  let definition, component, application
  const wx = Object.assign(platform, {
    getWindowInfo: () => ({ windowWidth: 390 }),
    pageScrollTo() {}, stopPullDownRefresh() {},
    navigateTo: arg => actions.push(['navigateTo', arg.url]),
    navigateBack: () => actions.push(['back']),
    switchTab: arg => actions.push(['switchTab', arg.url]),
    showToast: arg => actions.push(['toast', arg.title]),
    setClipboardData: arg => { actions.push(['copy', arg.data]); arg.success() },
    showModal: arg => { actions.push(['modal', arg.title]); arg.success?.({ confirm: true }) }
  })
  const globals = {
    wx, getApp: () => ({ store }), Page: options => { definition = options },
    Component: options => { component = options }, App: options => { application = options },
    getCurrentPages: () => [{ route: 'pages/versions/index' }]
  }
  const old = Object.getOwnPropertyDescriptors(globalThis)
  Object.assign(globalThis, globals)
  t.after(() => {
    for (const page of views) page.onUnload()
    clearTimeout(store.account.timer)
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key])
      else delete globalThis[key]
    }
  })
  function load(path) {
    delete mini.cache[mini.resolve(path)]
    mini(path)
  }
  load('./app.js')
  load('./custom-tab-bar/index.js')
  for (const route of mini('./app.json').pages) {
    load('./' + route)
    definitions[route.split('/')[1]] = definition
  }
  function open(name, options = {}) {
    const source = definitions[name]
    const page = {
      ...source, data: structuredClone(source.data),
      setData(fields) { Object.assign(this.data, structuredClone(fields)) },
      getTabBar() { return { setData: ({ selected }) => { this.tab = selected } } }
    }
    views.add(page)
    page.onLoad(options)
    page.onShow()
    return page
  }
  return { store, open, actions, wx, component, application }
}

export const tap = (dataset = {}, value) => ({ currentTarget: { dataset }, detail: { value } })
