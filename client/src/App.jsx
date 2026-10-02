import PublicHeader from './components/layout/PublicHeader.jsx';
import PublicFooter from './components/layout/PublicFooter.jsx';
import HomePage from './pages/public/HomePage.jsx';

import './styles/public-layout.css';
import './styles/home.css';

function App() {
  return (
    <>
      <PublicHeader />
      <HomePage />
      <PublicFooter />
    </>
  );
}

export default App;