import '../ui/styles.css';
import './lab.css';
import { LabShell } from './labShell';

const root = document.getElementById('lab');
if (root) {
  const shell = new LabShell();
  root.appendChild(shell.element);
  window.addEventListener('beforeunload', () => shell.destroy(), { once: true });
}
