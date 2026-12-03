import { Moon, Sun } from 'lucide-react'
import { toggleTheme, useTheme } from '../lib/theme'

export default function ThemeToggle() {
  const theme = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="icon-btn group"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
    >
      {/* both icons are drawn; CSS shows the right one before the script runs */}
      <Sun className="only-dark h-5 w-5 transition-transform duration-500 group-hover:rotate-45" aria-hidden="true" />
      <Moon className="only-light h-5 w-5 transition-transform duration-500 group-hover:-rotate-12" aria-hidden="true" />
    </button>
  )
}
