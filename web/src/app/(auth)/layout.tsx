import Image from 'next/image'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm">
        <Image
          src="/brand/untapped-logo.png"
          alt="Untapped Potential"
          width={160}
          height={160}
          priority
          className="mx-auto mb-8 h-auto w-40"
        />
        {children}
      </div>
    </div>
  )
}
