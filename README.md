# Watch Wave

Watch Wave is a movie and TV tracker built with Next.js and the TMDB API. Browse movies, series and people, keep track of what you watch, and find out where to stream it.

Live demo: [Watch Wave](https://watch-wave-beta.vercel.app/)

## Table of Contents

- [Motivation](#motivation)
- [Features](#features)
- [Installation](#installation)
- [Scripts](#scripts)
- [Technologies Used](#technologies-used)
- [Contributing](#contributing)
- [Credits](#credits)

## Motivation

The idea behind Watch Wave stemmed from the desire to create a user-friendly platform where movie and TV show enthusiasts can easily access information about their favorite entertainment content. With the proliferation of streaming services and the vast amount of content available, it can be overwhelming for users to keep track of what they want to watch. Watch Wave aims to simplify this process by providing a centralized hub where users can discover, save, and organize their preferred movies, TV shows, and actors.

## Features

### Discover

- **Browse:** movies, series, seasons, episodes and people, with trailers, cast, reviews, images and recommendations.
- **Filter:** genre pages by year, rating, language and more, plus trending, keyword and network pages.
- **Search:** find movies, series and people from anywhere with Ctrl/Cmd+K.
- **Arabic:** a right-to-left Arabic version lives under `/ar`, with Arabic titles and descriptions; the navigation is translated and the pages are being translated.
- **Where to watch:** choose your country and streaming services, then filter genre pages and your watchlist to what is on them.

### Track (with an account)

- **Library:** favorites, a watchlist, watched titles and ratings from 1 to 10, with title search, a movie/series filter and sorting (also inside your lists).
- **Seen marks:** while you browse, cards show which titles you have watched or saved to your watchlist, and a collection says how many of its movies you have watched.
- **Pick for me:** get one suggestion from your watchlist, by type, length, genre and streaming service.
- **Episodes:** tick off episodes or whole seasons and pick up where you left off from the home page.
- **Upcoming:** recent and upcoming episodes of the series you follow, with a private calendar link (iCalendar) for Google, Apple or Outlook calendar.
- **Follow people:** new and upcoming titles from the actors, directors and other crew you follow.
- **Notes:** keep a private note on any movie or series, and search them all in one place.
- **Lists:** create your own lists and share them with a read-only link.
- **History:** a diary of what you marked as watched, day by day, by year or all time.
- **Stats:** hours watched, top genres, ratings and monthly activity, by year or all time.
- **Recommendations:** suggestions based on titles you liked.

### Your account and data

- **Sign in** with email, GitHub or Google, with email verification and password reset.
- **Import** ratings, watched titles and watchlists from IMDb or Letterboxd CSV exports.
- **Export** your library as a JSON file, or delete your account at any time.

## Installation

You need Node.js 20.9 or later, a Postgres database (the project uses [Neon](https://neon.tech)) and a [TMDB API key](https://developer.themoviedb.org/docs/getting-started).

1. Clone the repository and install the dependencies:

   ```bash
   git clone https://github.com/mohamedshehaby/watch-wave.git
   cd watch-wave
   npm install
   ```

2. Create a `.env` file in the project root:

   ```bash
   # Postgres: pooled connection for the app, direct connection for migrations
   # (without a pooler, use the same URL for both)
   DATABASE_URL=
   DATABASE_URL_UNPOOLED=

   # NextAuth: any long random string, e.g. from `openssl rand -base64 32`
   NEXTAUTH_SECRET=

   # OAuth apps, needed for GitHub and Google sign-in
   GITHUB_ID=
   GITHUB_SECRET=
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=

   # TMDB (the TMBD spelling is intentional)
   TMDB_API_KEY=
   TMBD_BASE_URL=https://api.themoviedb.org/3
   TMBD_IMAGE_BASE_URL=https://image.tmdb.org/t/p

   # Optional: public site URL, and Resend for verification and reset emails
   # NEXT_PUBLIC_SITE_URL=
   # RESEND_API_KEY=
   # EMAIL_FROM=
   ```

   Without `RESEND_API_KEY`, the app works but sends no emails.

3. Create the database tables and generate the Prisma client:

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```

4. Start the development server and open [http://localhost:3000](http://localhost:3000):

   ```bash
   npm run dev
   ```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test -- --run` | Run the unit tests once |
| `npx tsc --noEmit` | Check types |

Browser and screenshot checks are described in [scripts/visual/README.md](scripts/visual/README.md).

## Technologies Used

- Next.js 16 (App Router), React 19 and TypeScript
- HeroUI 3 and Tailwind CSS 4
- Prisma 6 with Postgres on Neon
- NextAuth.js (email and password, GitHub, Google)
- TanStack Query, Zod and React Hook Form
- next-intl (English and Arabic)
- Resend for email
- Vitest and Playwright
- Deployed on Vercel

## Contributing

Contributions are welcome! To contribute to the project, please follow these steps:

1. Fork the repository.
2. Create a new branch (git checkout -b feature/improvement).
3. Make your changes.
4. Commit your changes (git commit -m 'Add some feature').
5. Push to the branch (git push origin feature/improvement).
6. Create a new Pull Request.

## Credits

Movie, series and people data comes from [TMDB](https://www.themoviedb.org), and streaming availability from [JustWatch](https://www.justwatch.com). This product uses the TMDB API but is not endorsed or certified by TMDB.
