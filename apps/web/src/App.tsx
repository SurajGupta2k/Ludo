import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
/* Base design system first, so landing.css / game.css layer over it. */
import './styles.css';
import Home from './pages/Home';
import HowToPlay from './pages/HowToPlay';
import Magic from './pages/Magic';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import Create from './pages/Create';
import Join from './pages/Join';
import Invite from './pages/Invite';
import Room from './pages/Room';
import Computer from './pages/Computer';

/* Original mark: four jewel diamonds around a gold centre, in a lozenge. */
function LogoMark() {
  return (
    <span className="logo-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <path d="M16 2 30 16 16 30 2 16Z" stroke="#d4af37" strokeWidth="1.6" />
        <path d="M16 6.5 19.5 10 16 13.5 12.5 10Z" fill="#d63a4e" />
        <path d="M25.5 16 22 19.5 18.5 16 22 12.5Z" fill="#1f9d63" />
        <path d="M16 25.5 12.5 22 16 18.5 19.5 22Z" fill="#e8b10e" />
        <path d="M6.5 16 10 12.5 13.5 16 10 19.5Z" fill="#2f6fd0" />
        <circle cx="16" cy="16" r="1.7" fill="#f3d27a" />
      </svg>
    </span>
  );
}

export default function App() {
  const { pathname } = useLocation();
  // Game screens get a compact shell so the board keeps the vertical space.
  const inGame = pathname.startsWith('/room/') || pathname === '/computer';
  return (
    <div className={`app-shell${inGame ? ' app-shell--game' : ''}`}>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="logo" aria-label="Ludo Magic Rooms home">
            <LogoMark />
            <span className="logo-text">
              <span className="logo-name">Ludo Magic Rooms</span>
              <span className="logo-tag">Classic · Magic · Friends</span>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/how-to-play">How to Play</NavLink>
            <NavLink to="/magic">Magic</NavLink>
          </nav>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/create" element={<Create />} />
        <Route path="/join" element={<Join />} />
        <Route path="/r/:code" element={<Invite />} />
        <Route path="/room/:code" element={<Room />} />
        <Route path="/computer" element={<Computer />} />
        <Route path="/how-to-play" element={<HowToPlay />} />
        <Route path="/magic" element={<Magic />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={
          <main className="page narrow">
            <div className="page-head">
              <span className="eyebrow">Off the board</span>
              <h1>Page not found</h1>
              <p className="muted">That page wandered off the board.</p>
              <div className="royal-divider" aria-hidden="true"><span /></div>
            </div>
            <Link className="btn btn-primary btn-big" to="/">Back home</Link>
          </main>
        } />
      </Routes>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>© {new Date().getFullYear()} Ludo Magic Rooms</span>
          <nav aria-label="Legal">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
