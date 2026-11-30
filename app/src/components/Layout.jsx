// Same shell as Accord: side panel (collapsible), top bar with crumbs, light/dark switch. Design workspace only.
import React, { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLoad } from './ui.jsx'
import Connect from './Connect.jsx'
import { EMBED, routeToCrm, initialTheme } from '../embed.js'

const NAV = [
  { label: 'Design engine', items: [['/', 'Overview', '01', true], ['/projects', 'Projects', '02'], ['/typology', 'Typology', '02b'], ['/vocabulary', 'Space vocabulary', '03'], ['/survey', 'Style survey', '03b'], ['/references', 'Reference images', '03c'], ['/jobs', 'Codex jobs', '04']] },
  { label: 'Library', items: [['/library', 'Asset library', '05'], ['/vendors', 'Vendors and products', '06']] },
  { label: 'Engine', items: [['/engine', 'Engine and Codex', '07']] }
]
export default function Layout() {
  const [col, setCol] = useState(() => localStorage.getItem('de.side') === '1')
  const [theme, setTheme] = useState(() => (EMBED && initialTheme()) || localStorage.getItem('de.theme') || 'dark')
  const loc = useLocation()
  const health = useLoad('/api/health', 15000)
  useEffect(() => { document.documentElement.dataset.theme = theme; if (!EMBED) localStorage.setItem('de.theme', theme) }, [theme])
  // inside Accord: follow its theme, and tell it where we are so its side panel and address stay in step
  useEffect(() => { if (!EMBED) return; const on = (e) => { if (e.data?.type === 'de-theme') setTheme(e.data.theme) }; window.addEventListener('message', on); return () => window.removeEventListener('message', on) }, [])
  useEffect(() => { if (EMBED) routeToCrm(loc.pathname) }, [loc.pathname])
  useEffect(() => { localStorage.setItem('de.side', col ? '1' : '0') }, [col])
  const crumb = NAV.flatMap((g) => g.items).find(([to, , , end]) => (end ? loc.pathname === to : loc.pathname.startsWith(to)))?.[1] || 'Design engine'
  const h = health.data
  const sync = health.error ? ['s-error', 'Engine offline'] : !h ? ['', 'Connecting'] : h.jobs.running ? ['s-syncing', 'Codex running'] : ['s-synced', 'Engine ready']
  // inside Accord (Accord Design → Accord design engine): the engine's sections as one row of tabs, under Accord's own header
  if (EMBED) return <div className="embedded">
    <nav className="embed-tabs"><span className="embed-title">Accord design engine</span>
      {NAV.flatMap((g) => g.items).map(([to, t, , end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => 'embed-tab' + (isActive ? ' on' : '')}>{t}</NavLink>)}
      <span className={'embed-dot ' + (health.error ? 'bad' : 'ok')} title={health.error ? 'Engine not reachable' : 'Engine ready'} /></nav>
    {health.error ? <Connect error={health.error} needKey={health.needKey} /> : <Outlet />}</div>
  return <div className={'shell' + (col ? ' collapsed' : '')}>
    <aside className="side">
      <div className="brand" onClick={() => setCol(!col)} title="Collapse the side panel"><div className="mark">A</div><div><div className="brand-name">Accord</div><div className="brand-sub">Design engine</div></div></div>
      {NAV.map((g) => <div key={g.label} className="nav-group"><div className="nav-label"><span className="dot" style={{ background: 'var(--m-accord)' }} /><span>{g.label}</span></div>
        {g.items.map(([to, t, n, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => 'nav-item' + (isActive ? ' on' : '')}><span className="ni">{n}</span><span className="nt">{t}</span></NavLink>)}</div>)}
      <div className="side-foot"><span className={'sync ' + sync[0]}><span className="sync-t">{sync[1]}</span></span>
        <button className="icon-btn" title="Light or dark" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button></div>
    </aside>
    <div className="main">
      <header className="top"><span className="crumb">Accord Design · {crumb}</span>
        <div className="top-right"><span className="label" style={{ color: 'var(--m-accord)' }}>OuTSDe · separate build, not merged</span></div></header>
      {health.error ? <Connect error={health.error} needKey={health.needKey} /> : <Outlet />}
    </div>
  </div>
}
