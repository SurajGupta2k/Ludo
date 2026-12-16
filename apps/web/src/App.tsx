import { Link, NavLink, Route, Routes } from 'react-router-dom';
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
import './styles.css';

export default function App() {
  return (
    <div className="app-shell">
      <header className="site-header">
        <Link to="/" className="logo" aria-label="Ludo Magic Rooms home">
          <span className="logo-mark" aria-hidden="true">🎲</span> Ludo Magic Rooms
        </Link>
        <nav className="site-nav" aria-label="Main">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/how-to-play">How to Play</NavLink>
          <NavLink to="/magic">Magic</NavLink>
        </nav>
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
            <h1>Page not found</h1>
            <p className="muted">That page wandered off the board.</p>
            <Link className="btn btn-primary" to="/">Back home</Link>
          </main>
        } />
      </Routes>
      <footer className="site-footer">
        <span>© {new Date().getFullYear()} Ludo Magic Rooms</span>
        <nav aria-label="Legal">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
