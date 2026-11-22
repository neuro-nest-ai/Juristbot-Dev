import { render, screen } from '@testing-library/react';
import App from './App';

test('renders the JuristBot landing page', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: /Legal AI Software for Indian Lawyers/i })).toBeTruthy();
});
