import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import '@fontsource/marcellus';
import '@fontsource-variable/jost';
import './styles.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user" transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}><App /></MotionConfig>,
);
