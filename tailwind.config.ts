import animate from "tailwindcss-animate";
import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
  	container: {
  		center: true,
  		padding: '1rem',
  		screens: {
  			'2xl': '1200px'
  		}
  	},
  	extend: {
  		colors: {
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			},
			// ── Raw brand palette ──
			midnight:      'hsl(220 55% 10%)',
			navy:          'hsl(220 45% 16%)',
			olive:         'hsl(145 28% 28%)',
			'olive-light': 'hsl(145 20% 42%)',
			gold:          'hsl(38 85% 52%)',
			'gold-light':  'hsl(38 75% 65%)',
			limestone:     'hsl(38 18% 97%)',
			sand:          'hsl(38 22% 93%)',
			mist:          'hsl(220 15% 88%)',
  		},
  		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		keyframes: {
			'accordion-down': {
				from: { height: '0' },
				to: { height: 'var(--radix-accordion-content-height)' }
			},
			'accordion-up': {
				from: { height: 'var(--radix-accordion-content-height)' },
				to: { height: '0' }
			},
			'float-up': {
				'0%, 100%': { transform: 'translateY(0px)' },
				'50%': { transform: 'translateY(-12px)' }
			},
			'float-down': {
				'0%, 100%': { transform: 'translateY(0px)' },
				'50%': { transform: 'translateY(12px)' }
			},
			'fade-in-up': {
				from: { opacity: '0', transform: 'translateY(30px)' },
				to: { opacity: '1', transform: 'translateY(0)' }
			},
			'gradient-shift': {
				'0%': { backgroundPosition: '0% 50%' },
				'50%': { backgroundPosition: '100% 50%' },
				'100%': { backgroundPosition: '0% 50%' }
			},
			'shimmer': {
				'0%': { left: '-100%' },
				'100%': { left: '200%' }
			},
			'pulse-ring': {
				'0%': { transform: 'scale(1)', opacity: '0.8' },
				'100%': { transform: 'scale(1.4)', opacity: '0' }
			}
		},
		animation: {
			'accordion-down': 'accordion-down 0.2s ease-out',
			'accordion-up': 'accordion-up 0.2s ease-out',
			'float-up': 'float-up 4s ease-in-out infinite',
			'float-down': 'float-down 4s ease-in-out infinite',
			'float-up-delay': 'float-up 5s ease-in-out infinite 1.5s',
			'fade-in-up': 'fade-in-up 0.8s ease forwards',
			'gradient-shift': 'gradient-shift 6s ease infinite',
			'shimmer': 'shimmer 3s infinite',
			'pulse-ring': 'pulse-ring 2s ease-out infinite'
		},
		fontFamily: {
			sans: [
				'DM Sans',
				'ui-sans-serif',
				'system-ui',
				'-apple-system',
				'BlinkMacSystemFont',
				'sans-serif'
			],
			display: [
				'Sora',
				'ui-sans-serif',
				'system-ui',
				'sans-serif'
			],
			serif: [
				'Lora',
				'ui-serif',
				'Georgia',
				'Cambria',
				'Times New Roman',
				'Times',
				'serif'
			],
			mono: [
				'JetBrains Mono',
				'ui-monospace',
				'SFMono-Regular',
				'Menlo',
				'Monaco',
				'Consolas',
				'Liberation Mono',
				'Courier New',
				'monospace'
			]
		},
  		boxShadow: {
  			'2xs': 'var(--shadow-2xs)',
  			xs: 'var(--shadow-xs)',
  			sm: 'var(--shadow-sm)',
  			md: 'var(--shadow-md)',
  			lg: 'var(--shadow-lg)',
  			xl: 'var(--shadow-xl)',
  			'2xl': 'var(--shadow-2xl)'
  		}
  	}
  },
  plugins: [animate],
} satisfies Config;
