import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Check, ChevronDown, Clock3, Code2, Compass, Database, Filter, MapPin, Music2, Search, Ticket, Users, X } from 'lucide-react';
import './styles.css';
import './identity.css';

const API = import.meta.env.VITE_API_URL;
const fallback = [
  { id:'evt_101', title:'Battle of the Bands: Midnight Union', category:'Arts & Music', venue:'Student Union Main Stage · Fri 8:00 PM', capacity:180, registered_count:142, status:'OPEN', description:'Six student indie acts compete live on the Union main stage. Doors open at 7:30 PM with free cold brew.', image:'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=1100&q=85' },
  { id:'evt_102', title:'Ceramics Open Studio', category:'Arts & Music', venue:'Fine Arts Annex B · Sat 6:30 PM', capacity:30, registered_count:26, status:'OPEN', description:'Wheel throwing and glazing for all majors. Clay and tools provided at the studio.', image:'https://images.unsplash.com/photo-1565193298595-6d5b2e0f2a7c?auto=format&fit=crop&w=900&q=80' },
  { id:'evt_103', title:'Debate Union Finals', category:'Debate & Ideas', venue:'Founders Hall 201 · Sat 7:30 PM', capacity:120, registered_count:84, status:'OPEN', description:'Annual parliamentary championship on AI governance and campus free speech.', image:'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=900&q=80' },
  { id:'evt_104', title:'Observatory Stargazing', category:'Science & Night', venue:'Physics Roof · Sat 10:30 PM', capacity:45, registered_count:45, status:'FULL', description:'Guided deep-sky viewing through the rooftop refractor.', image:'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=900&q=80' },
];

async function request(path, options = {}) {
  const res = await fetch(`${API}${path}`, { ...options, headers: { ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) { const err = new Error(body?.message || body?.error || `Request failed (${res.status})`); err.status=res.status; throw err; }
  return body;
}
const rows = (v) => Array.isArray(v) ? v : (v?.events || v?.registrations || v?.data || v?.results || []);
const eventId = (e) => String(e?.id ?? e?.event_id ?? e?.uuid ?? '');
const niceError = (e) => e.status === 409 ? 'You already have a pass for this event.' : e.message;
const normalizeRole = (role) => {
  const value=String(role||'').trim().toLowerCase();
  if(value==='attendee'||value==='student'||value==='students')return 'students';
  if(value==='organizer')return 'organizer';
  if(value==='admin'||value==='administrator')return 'admin';
  return value;
};
const mergeUsers = (current, incoming) => {
  const users = new Map(current.map(user=>[`${user.role}:${user.id}`,user]));
  incoming.forEach(user=>users.set(`${user.role}:${user.id}`,user));
  return [...users.values()];
};

function App() {
  const [events,setEvents]=useState([]), [registrations,setRegistrations]=useState([]), [filter,setFilter]=useState('All events');
  const [query,setQuery]=useState(''), [userId,setUserId]=useState(''), [userRole,setUserRole]=useState('organizer'), [userDirectory,setUserDirectory]=useState([]), [activeTab,setActiveTab]=useState('Discover');
  const [loading,setLoading]=useState(true), [problem,setProblem]=useState(''), [notice,setNotice]=useState(''), [busy,setBusy]=useState('');
  const [selected,setSelected]=useState(null), [attendees,setAttendees]=useState([]), [expanded,setExpanded]=useState('');
  const [menu,setMenu]=useState(false);
  const eventList = events.length ? events : fallback;
  async function loadEvents() {
    setLoading(true); setProblem('');
    try {
      const nextEvents=rows(await request('/api/events'));
      setEvents(nextEvents);
      const organizerIds=[...new Set(nextEvents.map(e=>e.organizer_id).filter(Boolean).map(String))];
      if(organizerIds.length){
        setUserDirectory(current=>mergeUsers(current,organizerIds.map(id=>({id,role:'organizer'}))));
        setUserId(current=>organizerIds.includes(current)?current:organizerIds[0]);
        setUserRole('organizer');
      }
    }
    catch(e) { setProblem(`Could not load events from the service. ${e.message}`); }
    finally { setLoading(false); }
  }
  async function loadRegistrations(id=userId) {
    try { setRegistrations(rows(await request(`/api/me/registrations?user_id=${encodeURIComponent(id)}`, {headers:{'X-User-ID':id}}))); }
    catch { setRegistrations([]); }
  }
  async function loadOrganizerAttendees(id, sourceEvents=events) {
    const ownedEvents=sourceEvents.filter(e=>String(e.organizer_id||'')===id);
    const responses=await Promise.all(ownedEvents.map(async e=>{
      try{return rows(await request(`/api/events/${encodeURIComponent(eventId(e))}/registrations`,{headers:{'X-User-ID':id}}));}
      catch{return [];}
    }));
    const discovered=responses.flat().map(reg=>{
      const user=reg.users||reg.user||{};
      const attendeeId=String(user.id||reg.user_id||'');
      return attendeeId?{id:attendeeId,role:normalizeRole(user.role)||'students'}:null;
    }).filter(Boolean);
    setUserDirectory(current=>mergeUsers(current,discovered));
  }
  useEffect(()=>{loadEvents();},[]);
  useEffect(()=>{
    if(!userId)return;
    loadRegistrations(userId);
    if(userRole==='organizer')loadOrganizerAttendees(userId);
  },[userId,userRole,events]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),3400);return()=>clearTimeout(t)},[notice]);
  const visible = useMemo(()=>eventList.filter(e=>{
    const status=String(e.status||'OPEN').toUpperCase();
    const category=e.category||e.category_name||'Campus life';
    const matchesFilter=filter==='All events'||(filter==='Open spots'?status==='OPEN':category===filter);
    return matchesFilter && `${e.title} ${category} ${e.venue}`.toLowerCase().includes(query.toLowerCase());
  }),[eventList,filter,query]);
  const myIds = new Set(registrations.map(r=>String(r.event_id ?? r.event?.id ?? r.eventId ?? '')));
  const featured=eventList[0];
  const availableRoles=['organizer','students','admin'];
  const availableUserIds=userDirectory.filter(user=>user.role===userRole).map(user=>user.id);
  async function register(e) {
    if(!userId.trim()){setNotice('Enter your campus user ID first.');return;}
    setBusy(eventId(e));
    try {
      await request('/api/registrations',{method:'POST',headers:{'X-User-ID':userId.trim()},body:JSON.stringify({user_id:userId.trim(),event_id:eventId(e)})});
      setNotice('Your pass is confirmed. See you there!'); await Promise.all([loadEvents(),loadRegistrations()]);
    } catch(err) { setNotice(niceError(err)); if(err.status===409) await loadRegistrations(); }
    finally {setBusy('');}
  }
  async function details(e) {
    setSelected(e); setAttendees([]);
    try { const data=await request(`/api/events/${encodeURIComponent(eventId(e))}`); setSelected(data?.event||data?.data||data||e); }
    catch { /* Keep the event card details available when detail lookup is offline. */ }
  }
  async function showAttendees(e) {
    await details(e);
    try {const data=await request(`/api/events/${encodeURIComponent(eventId(e))}/registrations`);setAttendees(rows(data));}
    catch(err){setNotice(`Attendee list unavailable: ${err.message}`)}
  }
  const categories=['All events','Open spots',...new Set(eventList.map(e=>e.category||e.category_name).filter(Boolean))];
  const count=eventList.length;
  return <div className="app-shell">
    <header className="topbar"><div className="topbar-inner">
      <a className="brand" href="#top"><span className="brand-mark"><Activity size={19}/></span><span>Quad<span className="brand-light">Pulse</span></span></a>
      <div className="identity-pickers" aria-label="Demo user switcher">
        <div className="campus-picker"><Database size={15}/><label htmlFor="user-role">Role</label><select id="user-role" value={userRole} onChange={e=>{const role=e.target.value;setUserRole(role);const nextId=userDirectory.find(user=>user.role===role)?.id||'';setUserId(nextId);if(!nextId)setRegistrations([])}} aria-label="Select user role">{availableRoles.map(role=><option key={role} value={role}>{role.charAt(0).toUpperCase()+role.slice(1)}</option>)}</select><ChevronDown size={14}/></div>
        <div className="campus-picker"><label htmlFor="campus-id">ID</label><select id="campus-id" value={userId} onChange={e=>setUserId(e.target.value)} disabled={!availableUserIds.length} aria-label="Select user ID">{availableUserIds.length?availableUserIds.map(id=><option key={id} value={id}>{id}</option>):<option value="">No IDs returned</option>}</select><ChevronDown size={14}/></div>
      </div>
      <nav className="main-nav"><button className={activeTab==='Discover'?'nav-active':''} onClick={()=>setActiveTab('Discover')}><Compass size={16}/> Discover</button><button className={activeTab==='Passes'?'nav-active':''} onClick={()=>setActiveTab('Passes')}><Ticket size={16}/> My passes <span className="nav-count">{registrations.length}</span></button></nav>
      <a className="nav-cta" href="#events">Explore events <ArrowUpRight size={16}/></a>
    </div></header>
    <main id="top" className="page">
      <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> YOUR CAMPUS, IN MOTION</div><h1>Make room for<br/><span>something memorable.</span></h1><p className="intro">The best things happening on campus, all in one place.</p></div><div className="date-chip"><CalendarDays size={16}/><span>THE CAMPUS EDITION</span><b>Fall · 2026</b></div></section>
      <section className="hero" aria-label="Featured campus event"><div className="hero-image" style={{backgroundImage:`linear-gradient(90deg,rgba(15,17,22,.96) 0%,rgba(15,17,22,.78) 43%,rgba(15,17,22,.10) 100%),url('${featured?.image||fallback[0].image}')`}}/><div className="hero-content"><div className="hero-tag"><span className="live-dot"/> THIS WEEK’S SPOTLIGHT <span className="api-hint">· GET /api/events</span></div><h2>{featured?.title||'A campus worth showing up for.'}</h2><p>{featured?.description||'Find your people and make the night yours.'}</p><div className="hero-meta"><span><MapPin size={15}/>{featured?.venue||'Across campus'}</span><span><Users size={15}/>{featured?.registered_count??0} going</span></div><div className="hero-actions"><button className="button-primary" onClick={()=>featured&&register(featured)} disabled={busy===eventId(featured||{})||String(featured?.status).toUpperCase()==='FULL'}>{busy===eventId(featured||{})?'Getting pass…':'Get your pass'}<ArrowUpRight size={16}/></button><button className="button-quiet" onClick={()=>featured&&details(featured)}>Event details <ArrowDownRight size={15}/></button></div></div><div className="hero-counter"><span>01</span><i/><span>0{Math.max(1,Math.min(count,4))}</span></div></section>
      <section id="events" className="events-section">
        <div className="section-heading"><div><div className="eyebrow muted">FIND YOUR NEXT THING</div><h2>Coming up on campus<span className="orange">.</span></h2><p>Little moments, big nights, and everything in between.</p></div><div className="event-tools"><div className="searchbox"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search events" aria-label="Search events"/><kbd>⌘ K</kbd></div><div className="filter-wrap"><button className="filter-trigger" onClick={()=>setMenu(!menu)}><Filter size={15}/>{filter}<ChevronDown size={14}/></button>{menu&&<div className="filter-menu">{categories.map(c=><button key={c} onClick={()=>{setFilter(c);setMenu(false)}}>{c}{filter===c&&<Check size={14}/>}</button>)}</div>}</div></div></div>
        <div className="filter-chips">{categories.map(c=><button className={filter===c?'chip selected':'chip'} key={c} onClick={()=>setFilter(c)}>{c}</button>)}</div>
        {problem&&<div className="alert"><span>{problem}</span><button onClick={loadEvents}>Retry</button></div>}
        {loading&&<div className="loading-note"><span className="spinner"/> Waking up the event board…</div>}
        {!loading&&!visible.length&&<div className="empty-state">No events match that search. Try another filter.</div>}
        <div className="event-grid">{visible.map((e,i)=>{
          const id=eventId(e), status=String(e.status||'OPEN').toUpperCase(), capacity=Number(e.capacity||0), registered=Number(e.registered_count||e.attendee_count||0), pct=capacity?Math.min(100,Math.round(registered/capacity*100)):0, owned=myIds.has(id);
          return <article className={`event-card ${i===0?'event-feature-card':''}`} key={id||i}>
            <div className="card-photo" style={{backgroundImage:`url('${e.image||e.image_url||fallback[i%fallback.length].image}')`}}><span className="category-label">{e.category||e.category_name||'Campus life'}</span><button className="bookmark" aria-label="Show event details" onClick={()=>details(e)}><ArrowUpRight size={16}/></button></div>
            <div className="card-body"><div className="card-status"><span className={status==='OPEN'?'status-open':'status-muted'}><i/>{status==='OPEN'?'OPEN FOR REGISTRATION':status}</span><span className="mono-count">{capacity?`${registered} / ${capacity}`:'Registration open'}</span></div>
              <h3>{e.title||'Campus event'}</h3><div className="event-location"><MapPin size={14}/>{e.venue||e.location||'Campus venue'}{e.date&&<><span className="dot-separator">·</span><Clock3 size={13}/>{e.date}</>}</div>
              <div className="capacity"><div><span style={{width:`${pct}%`}}/></div><small>{capacity?`${Math.max(0,capacity-registered)} spots left`:'Come join us'}</small></div>
              {expanded===id&&<div className="db-meta"><span>event_id <b>{id}</b></span><button onClick={()=>showAttendees(e)}><Users size={13}/> Attendees</button></div>}
              <div className="card-actions"><button className={owned?'button-registered':'button-card'} onClick={()=>owned?setNotice('You already have a pass for this event.'):register(e)} disabled={busy===id||(!owned&&status!=='OPEN')}>{busy===id?'Working…':owned?<><Check size={15}/> Pass saved</>:status==='OPEN'?'Get a pass':status}</button><button className="icon-button" aria-label="Show event IDs" onClick={()=>setExpanded(expanded===id?'':id)}><Code2 size={16}/></button><button className="details-button" onClick={()=>details(e)}>Details</button></div>
            </div>
          </article>;
        })}</div>
        <div className="endpoint-note"><span className="api-pip"/> LIVE FROM CAMPUS API <span>·</span> {count} EVENTS <span>·</span> <code>GET /api/events</code></div>
      </section>
      <section className="bottom-strip"><div className="bottom-icon"><Music2 size={20}/></div><div><b>Good plans travel fast.</b><p>Pick a campus ID above to see your passes across devices.</p></div><button onClick={()=>{setActiveTab('Passes');window.scrollTo({top:0,behavior:'smooth'})}}>See my passes <ArrowUpRight size={15}/></button></section>
      <footer><span>QUADPULSE <i>·</i> YOUR CAMPUS EVENT HUB</span><span>Built for the moments between classes.</span></footer>
    </main>
    {notice&&<div className="toast" role="status"><span className="toast-check"><Check size={15}/></span>{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><section className="detail-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelected(null)} aria-label="Close"><X size={18}/></button><div className="modal-photo" style={{backgroundImage:`url('${selected.image||selected.image_url||fallback[0].image}')`}}/><div className="modal-copy"><span className="eyebrow muted">{selected.category||'CAMPUS EVENT'} <span className="api-hint">· GET /api/events/{eventId(selected)}</span></span><h2>{selected.title}</h2><p>{selected.description||'Find your people and make the night yours.'}</p><div className="modal-facts"><span><MapPin size={15}/>{selected.venue||selected.location||'Campus venue'}</span><span><Users size={15}/>{selected.registered_count??0}{selected.capacity?` / ${selected.capacity}`:''} going</span></div><div className="attendee-area"><button className="attendee-toggle" onClick={()=>showAttendees(selected)}><Users size={15}/> Load attendee list <span className="api-hint">GET /api/events/{eventId(selected)}/registrations</span></button>{attendees.length>0&&<div className="attendees">{attendees.map((a,i)=><div key={a.id||i}><span>{a.name||a.user_name||a.user_id||a.email||`Attendee ${i+1}`}</span><small>{a.created_at||''}</small></div>)}</div>}</div><button className="button-primary modal-register" onClick={()=>register(selected)}><Ticket size={16}/> Register for this event</button></div></section></div>}
    {activeTab==='Passes'&&<div className="passes-popover"><button className="modal-close" onClick={()=>setActiveTab('Discover')}><X size={17}/></button><div className="eyebrow muted">YOUR CAMPUS PASSES</div><h2>Saved for you<span className="orange">.</span></h2><div className="mono-line"><Database size={14}/> {userId} <span>·</span> GET /api/me/registrations</div>{registrations.length===0?<div className="empty-state">No passes yet. Find something good and claim your spot.</div>:registrations.map((r,i)=>{const ev=eventList.find(e=>eventId(e)===String(r.event_id??r.event?.id??''));return <div className="pass-row" key={r.id||i}><Ticket size={18}/><div><b>{r.event?.title||ev?.title||`Event ${r.event_id||''}`}</b><small>{r.created_at||'Registration confirmed'}</small></div></div>})}</div>}
  </div>
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
