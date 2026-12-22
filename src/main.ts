import './ui/styles.css';
import { mountAlekseevskayaFishing } from './embed';

const root = document.getElementById('app');
if (root) {
  mountAlekseevskayaFishing(root);
}
