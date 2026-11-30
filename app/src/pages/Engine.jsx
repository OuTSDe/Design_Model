import React from 'react'
import { Page, Card, Button, Badge, KV, useLoad, useNotify } from '../components/ui.jsx'
import { api } from '../api.js'
export default function Engine() {
  const H = useLoad('/api/health'); const S = useLoad('/api/server'); const DC = useLoad('/api/drive-cache', 10000); const notify = useNotify(); const h = H.data, sv = S.data
  const test = async () => { try { await api.post('/api/jobs', { type: 'ping' }); notify('Test sent. Open Codex jobs to see the answer.') } catch (e) { notify(e.message, 'bad') } }
  const restart = async () => { try { await api.post('/api/restart'); notify('Restarting with the latest code…'); setTimeout(() => location.reload(), 6000) } catch (e) { notify(e.message, 'bad') } }
  return <Page title="Engine and Codex" subtitle="The local engine server on this PC: where it keeps files, where it reads Accord from, and whether Codex CLI answers.">
    <Card title="Status" actions={<><Button size="sm" onClick={H.reload}>Check again</Button><Button size="sm" onClick={restart}>Update and restart</Button><Button size="sm" variant="primary" onClick={test}>Test Codex</Button></>}>
      {H.error ? <div className="note">{H.error}</div> : h && <KV rows={[['Engine', h.engine], ['Design_Model folder', h.root], ['Accord export', h.export || 'Not found: set accordExport in engine/config.json'],
        ['Codex CLI', <span key="c"><Badge tone={h.codex.ok ? 'good' : 'bad'}>{h.codex.ok ? 'Found' : 'Not found'}</Badge> <span className="small muted">{h.codex.detail}</span></span>], ['Codex command', <span key="cc" className="mono small">{h.codexCommand}</span>], ['Jobs', `${h.jobs.running} running · ${h.jobs.queued} queued`]]} />}
    </Card>
    <Card title="Google Drive memory" actions={<Button size="sm" onClick={async () => { try { await api.post('/api/drive-cache/clear'); DC.reload(); notify('The engine reads the Drive afresh: files added by hand now show') } catch (e) { notify(e.message, 'bad') } }}>Re-read the Drive now</Button>}>
      <p className="small" style={{ marginTop: 0 }}>Every file on Google Drive is slow to open, so the engine remembers the folders and small files it has read. Changes made through this app show at once. Files added on the Drive by hand show within about a minute, or straight away with <b>Re-read the Drive now</b>.</p>
      {DC.data && <KV rows={[['Folders remembered', DC.data.folders], ['Small files remembered', DC.data.files], ['Answered from memory', `${DC.data.hits} · read from the Drive: ${DC.data.misses}`]]} />}
    </Card>
    <Card title="Sharing with the team">{!sv ? null : sv.server ? <>
      <p style={{ marginTop: 0 }}>This laptop is the <b>Design Engine server</b>. On the other laptops, open one of these addresses (same Wi-Fi or office network), or the GitHub page, and enter the access key:</p>
      <KV rows={[['Team address', sv.addresses.join(' · ') || 'no network found'], ['Access key', sv.accessKey ? <span key="k" className="mono">{sv.accessKey}</span> : '(only shown on the server laptop)'], ['Allowed pages', sv.allowedOrigins.join(' · ')]]} /></>
      : <p style={{ margin: 0 }}>Only this laptop can use this engine. To share it with the team, close this window and start <span className="mono">Start Design Server.cmd</span> instead of <span className="mono">Start Design Engine.cmd</span>.</p>}</Card>
    <Card title="Settings (engine/config.json)"><ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
      <li><span className="mono">codex.args</span>: the flags for <span className="mono">codex exec</span>. Default: <span className="mono">exec --skip-git-repo-check --sandbox workspace-write</span>.</li>
      <li><span className="mono">codex.imageFlag</span>: how images are attached (<span className="mono">-i</span>).</li>
      <li><span className="mono">accordExport</span>: the nightly Accord Excel export, read only.</li>
      <li>Prompts for each job are in <span className="mono">engine/prompts/</span>. Edit them to change how Codex is asked.</li></ul></Card>
  </Page>
}
