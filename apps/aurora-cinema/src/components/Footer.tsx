export function Footer() {
  return (
    <footer className="mx-5 mb-28 mt-16 sm:mx-10 md:mb-10 lg:mx-14">
      <div className="glass flex flex-col gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-4">
          <span className="rounded-lg bg-[linear-gradient(90deg,#90cea1,#3cbec9,#00b3e5)] px-2.5 py-1 text-sm font-black tracking-tight text-[#0d253f]" aria-label="TMDB">TMDB</span>
          <p className="max-w-xl text-xs leading-relaxed text-white/60">
            This product uses the TMDB API but is not endorsed or certified by TMDB. Movie and TV metadata and images courtesy of{' '}
            <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" className="text-white/80 underline-offset-2 hover:underline">The Movie Database</a>. Streaming availability by JustWatch. Trailers play via YouTube.
          </p>
        </div>
        <p className="text-xs text-white/45">© {new Date().getFullYear()} Aurora Empire · Aurora Cinema</p>
      </div>
    </footer>
  )
}
