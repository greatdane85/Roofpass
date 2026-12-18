import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import AgentView from './views/AgentView.jsx';
import CertificateView from './views/CertificateView.jsx';
import HomeownerView from './views/HomeownerView.jsx';
import PartnerView, { InspectionForm } from './views/PartnerView.jsx';

function roleFromUrl() {
  const role = new URLSearchParams(location.search).get('role');
  if (role === 'homeowner' || role === 'partner' || role === 'agent') return role;
  return 'agent';
}

export default function App() {
  const [meta, setMeta] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [homes, setHomes] = useState([]);
  const [stats, setStats] = useState(null);
  const [role, setRole] = useState(roleFromUrl);
  const [selectedId, setSelectedId] = useState(null);
  const [bundle, setBundle] = useState(null);
  const [screen, setScreen] = useState('main');
  const [gradeFilter, setGradeFilter] = useState('');
  const [urgency, setUrgency] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const picked = useRef(false);

  useEffect(() => {
    let cancel = false;
    api('/api/meta').then((data) => {
      if (!cancel) setMeta(data);
    }).catch((err) => {
      if (!cancel) {
        setError(err.message);
        setLoading(false);
      }
    });
    return () => { cancel = true; };
  }, []);

  useEffect(() => {
    if (!meta) return undefined;
    let cancel = false;
    (async () => {
      try {
        const all = await api('/api/homes');
        if (cancel) return;
        setCatalog(all.homes);
        setStats(all.stats);
        if (!picked.current) {
          picked.current = true;
          const params = new URLSearchParams(location.search);
          let nextRole = roleFromUrl();
          const requestedHome = Number(params.get('home'));
          let id = Number.isInteger(requestedHome) && requestedHome > 0 ? requestedHome : null;
          const requestedScreen = params.get('screen');
          if (params.get('invite')) {
            try {
              const invited = await api(`/api/invites/${encodeURIComponent(params.get('invite'))}`);
              id = invited.home.id;
              nextRole = 'homeowner';
            } catch (err) {
              setError(err.message);
            }
          }
          setRole(nextRole);
          setSelectedId(id || all.homes.find((home) => home.grade === 'C')?.id || all.homes[0]?.id || null);
          if (requestedScreen === 'certificate' || requestedScreen === 'inspect' || requestedScreen === 'detail') {
            setScreen(requestedScreen);
          }
        }
        setLoading(false);
      } catch (err) {
        if (!cancel) {
          setError(err.message);
          setLoading(false);
        }
      }
    })();
    return () => { cancel = true; };
  }, [meta, tick]);

  useEffect(() => {
    if (!meta) return undefined;
    let cancel = false;
    const params = new URLSearchParams();
    if (gradeFilter) params.set('grade', gradeFilter);
    if (urgency) params.set('urgency', urgency);
    const query = params.toString();
    api(`/api/homes${query ? `?${query}` : ''}`).then((data) => {
      if (!cancel) setHomes(data.homes);
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [meta, tick, gradeFilter, urgency]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let cancel = false;
    api(`/api/homes/${selectedId}`).then((data) => {
      if (!cancel) setBundle(data);
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [selectedId, tick]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, role]);

  function refresh() {
    setTick((value) => value + 1);
  }

  function chooseRole(next) {
    setRole(next);
    setScreen('main');
    const url = new URL(location.href);
    url.searchParams.set('role', next);
    url.searchParams.delete('invite');
    history.replaceState(null, '', url);
  }

  function onFilter(id) {
    if (id === 'all') {
      setGradeFilter('');
      setUrgency('');
      return;
    }
    if (id === '60-90' || id === 'under-60') {
      setUrgency((current) => (current === id ? '' : id));
      return;
    }
    setGradeFilter((current) => (current === id ? '' : id));
  }

  function openHome(id) {
    setSelectedId(id);
    setScreen('detail');
  }

  function openCertificate(id) {
    if (id) setSelectedId(id);
    setScreen('certificate');
  }

  function finishInspection(saved, options = {}) {
    setBundle(saved);
    setSelectedId(saved.home.id);
    setTick((value) => value + 1);
    if (options.openCertificate) setScreen('certificate');
  }

  const subtitle = !meta ? 'Roof health record' : {
    agent: `${meta.agency.name} · ${meta.agency.area}`,
    homeowner: 'Your roof, before renewal',
    partner: meta.partner.name,
  }[role];

  const bundleReady = bundle?.home?.id === selectedId;
  const showCertificate = screen === 'certificate' && bundleReady && bundle.certificates.length > 0;

  return (
    <div className="app">
      <a className="skip no-print" href="#main">Skip to content</a>
      <header className="app-header no-print">
        <div className="brand-row">
          <div>
            <div className="wordmark">RoofPass</div>
            <p className="brand-sub">{subtitle}</p>
          </div>
          <span className="working-title">Working title</span>
        </div>
        <div className="role-switch" role="tablist" aria-label="Demo role">
          <button type="button" data-testid="role-agent" aria-pressed={role === 'agent'} onClick={() => chooseRole('agent')}>Agent</button>
          <button type="button" data-testid="role-homeowner" aria-pressed={role === 'homeowner'} onClick={() => chooseRole('homeowner')}>Homeowner</button>
          <button type="button" data-testid="role-partner" aria-pressed={role === 'partner'} onClick={() => chooseRole('partner')}>Partner</button>
        </div>
      </header>
      <main id="main">
        {error && <p className="form-error banner" role="alert">{error}</p>}
        {loading && <p className="loading">Opening the Ascension book…</p>}
        {!loading && !meta && (
          <div className="column">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
        {showCertificate && (
          <CertificateView
            bundle={bundle}
            meta={meta}
            role={role}
            onBack={() => setScreen(role === 'agent' ? 'detail' : 'main')}
          />
        )}
        {screen === 'certificate' && !showCertificate && meta && !loading && (
          <p className="loading column">Opening the certificate…</p>
        )}
        {meta && stats && role === 'agent' && screen === 'main' && (
          <AgentView
            meta={meta}
            homes={homes}
            stats={stats}
            gradeFilter={gradeFilter}
            urgency={urgency}
            onFilter={onFilter}
            onOpen={openHome}
            onRefresh={refresh}
            screen="main"
          />
        )}
        {meta && role === 'agent' && screen === 'detail' && bundleReady && (
          <AgentView
            meta={meta}
            homes={homes}
            stats={stats}
            gradeFilter={gradeFilter}
            urgency={urgency}
            onFilter={onFilter}
            bundle={bundle}
            onBack={() => setScreen('main')}
            onCertificate={() => openCertificate()}
            onRefresh={refresh}
            screen="detail"
          />
        )}
        {meta && role === 'agent' && screen === 'detail' && !bundleReady && (
          <p className="loading column">Opening this home…</p>
        )}
        {meta && stats && role === 'homeowner' && screen === 'main' && (
          <HomeownerView
            meta={meta}
            catalog={catalog}
            selectedId={selectedId}
            bundle={bundleReady ? bundle : null}
            onSelect={setSelectedId}
            onCertificate={() => openCertificate()}
            onRefresh={refresh}
          />
        )}
        {meta && role === 'partner' && screen === 'main' && (
          <PartnerView
            meta={meta}
            tick={tick}
            onInspect={(id) => { setSelectedId(id); setScreen('inspect'); }}
            onCertificate={(id) => openCertificate(id)}
          />
        )}
        {meta && role === 'partner' && screen === 'inspect' && bundleReady && (
          <InspectionForm
            meta={meta}
            bundle={bundle}
            onBack={() => setScreen('main')}
            onDone={finishInspection}
          />
        )}
        {meta && role === 'partner' && screen === 'inspect' && !bundleReady && (
          <p className="loading column">Opening the 20-point form…</p>
        )}
      </main>
      {meta && screen !== 'certificate' && (
        <footer className="footer-note no-print">{meta.compliance.short}</footer>
      )}
    </div>
  );
}
