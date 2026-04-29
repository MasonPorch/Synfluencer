import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  weight: ['400', '500', '600', '700'],
})

export const metadata: Metadata = {
  title: 'Synfluencer — The Portal for Influencers',
  description: 'The premium platform connecting influencers with luxury brand opportunities, exclusive events, and management contracts.',
  openGraph: {
    title: 'Synfluencer — The Portal for Influencers',
    description: 'Where influence meets opportunity.',
    type: 'website',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} font-sans bg-bg text-white antialiased`}>
        {children}
      </body>
    </html>
  )
}
