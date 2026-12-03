import React, { useState } from 'react'
import { Page, Card, Button, Seg, useLoad, useNotify } from '../components/ui.jsx'
import { api } from '../api.js'
import { JobRow } from './Project.jsx'

const VIEWS = [['all', 'All'], ['queued', 'Waiting'], ['running', 'Running'], ['done', 'Done'], ['failed', 'Failed'], ['cancelled', 'Cancelled']]

export default function Jobs() {
  const J = useLoad('/api/jobs', 4000), Q = useLoad('/api/queue', 4000); const notify = useNotify(); const [view, setView] = useState('all')
  const js = J.data || []; const n = (s) => js.filter((j) => j.status === s).length
  const run = async (fn, msg) => { try { const r = await fn(); notify(msg(r)); J.reload(); Q.reload() } catch (e) { notify(e.message, 'bad') } }
  const clearQueue = () => confirm(`Remove all ${n('queued')} waiting job(s) from the Codex queue? Running jobs carry on.`) && run(() => api.post('/api/queue/clear', {}), (r) => `${r.waiting} waiting job(s) removed`)
  const stopAll = () => confirm(`Stop everything? ${n('queued')} waiting job(s) are removed and ${n('running')} running job(s) are stopped. Files Codex already wrote are kept.`) && run(() => api.post('/api/queue/clear', { running: true }), (r) => `${r.waiting} removed · ${r.stopped} stopped`)
  const q = Q.data || {}
  const pauseAll = () => confirm(`Pause the Codex queue?${n('running') ? ` The ${n('running')} running job(s) are stopped and put back in the queue (they start again from the beginning when run).` : ''} Nothing starts by itself until you resume; you can still start any job with its Run button.`) && run(() => api.post('/api/queue/pause', {}), (r) => `Queue paused${r.stopped ? ` · ${r.stopped} running job(s) put back in the queue` : ''}`)
  const resume = () => run(() => api.post('/api/queue/resume', {}), () => 'Queue resumed: waiting jobs start by themselves again')
  const state = q.held ? ['warn', 'Paused by the team', 'Nothing starts by itself. Press Run on the jobs you want, or Resume to let the queue carry on.']
    : q.pauseReason === 'Codex is signed out' ? ['bad', 'Codex is signed out', 'Codex refused the jobs because it is not signed in on the engine laptop. Open a terminal on that laptop and run: codex login. The engine checks every minute and the waiting jobs start by themselves once it is signed in.']
    : q.pausedUntil ? ['warn', 'Waiting for the Codex usage limit', `Codex said to try again at ${new Date(q.pausedUntil).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}. The engine tries one job every 15 minutes and carries on by itself as soon as Codex accepts it; Run starts a job now anyway.`]
    : q.draining ? ['warn', 'Waiting to restart', 'The engine restarts when the running jobs finish.']
    : ['good', 'Running by itself', `Up to ${q.max || 1} job(s) at a time, oldest first.${q.running >= (q.max || 1) && q.queued ? ' Both slots are busy, so the others wait; Run starts one now anyway.' : ''}`]
  const requeue = () => confirm(`Put the ${n('failed')} failed job(s) back in the queue? One per product, vendor batch or board; ones that have since been done again are skipped.`) && run(() => api.post('/api/jobs/requeue-failed', { all: true }), (r) => `${r.requeued} job(s) back in the queue${r.skipped ? ` · ${r.skipped} skipped (already done again or waiting)` : ''}`)
  const clearDone = () => confirm('Delete the records of all finished jobs (done, failed, cancelled)? The images and files they made stay in the folders.') && run(() => api.post('/api/jobs-clear', {}), (r) => `${r.removed} job record(s) deleted`)
  const shown = view === 'all' ? js : js.filter((j) => j.status === view)
  return <Page title="Codex jobs" subtitle="Every Codex CLI run: the command, the full prompt and the output. Open a job to read it; Re-run sends the same inputs again."
    actions={<>
      {q.held || q.pausedUntil ? <Button size="sm" variant="primary" onClick={resume}>Resume queue</Button> : <Button size="sm" onClick={pauseAll}>Pause all</Button>}
      <Button size="sm" disabled={!n('failed')} onClick={requeue}>Run failed jobs again ({n('failed')})</Button>
      <Button size="sm" disabled={!n('queued')} onClick={clearQueue}>Clear queue ({n('queued')})</Button>
      <Button size="sm" variant="danger" disabled={!n('queued') && !n('running')} onClick={stopAll}>Stop all</Button>
      <Button size="sm" variant="ghost" disabled={!(n('done') + n('failed') + n('cancelled'))} onClick={clearDone}>Delete finished</Button>
    </>}>
    {Q.data && <div className="note" style={{ marginBottom: 12 }}><b>Queue: {state[1]}</b> · {q.running} running · {q.queued} waiting. <span className="muted">{state[2]}</span></div>}
    <div style={{ marginBottom: 12 }}><Seg value={view} onChange={setView} options={VIEWS.map(([v, l]) => ({ value: v, label: v === 'all' ? `${l} ${js.length}` : `${l} ${n(v)}` }))} /></div>
    <Card>{!shown.length ? <div className="empty">No jobs here.</div> : shown.map((j) => <JobRow key={j.id} j={j} onChange={J.reload} showWhere />)}</Card>
  </Page>
}
