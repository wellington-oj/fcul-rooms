# Salas FCUL

A small site that maps every class in the Fénix timetables of Ciências ULisboa (FCUL) onto its room, so you can see which rooms are free at a given time.

- **Free rooms**: pick a day and a time window, get the rooms with no class in it (grouped by building, with when each one is free from and until).
- **Day grid**: every room as a timeline for the chosen day.
- **Room week**: one room's week, with previous/next week navigation.

The URL keeps your filters, so a link like `#date=2026-12-11&from=14:00&to=16:30&bld=8` can be bookmarked.

## Where the data comes from

`scraper/scrape.py` reads only public Fénix pages (no login):

1. starts from the degrees in `scraper/seeds.txt`,
2. lists each degree's courses (`/degrees/<slug>/paginas-de-disciplinas`),
3. reads each course's timetable (`/courses/<slug>/horario`), and follows links from course pages to discover more degrees,
4. writes `site/data/schedule.json` grouped by room.

It uses only the Python standard library. Run it yourself with:

```sh
python3 scraper/scrape.py            # ~1–2 minutes
python3 -m http.server -d site 8000  # then open http://localhost:8000
```

A GitHub Action (`.github/workflows/scrape-and-deploy.yml`) runs it every morning, commits the new snapshot (so the git history keeps every past day) and publishes the site to GitHub Pages. You can also run it by hand from the **Actions** tab → *Scrape Fénix and publish* → *Run workflow*.

## Seat counts

Fénix does not publish room capacities, so they live in `site/data/capacities.csv` (`room,seats,source`). It starts with the 22 computer rooms listed on FCUL's IT infrastructure page. To add a room, edit that file on GitHub and commit; the site redeploys by itself. Rooms not in the file show "? seats", and the *Min. seats* filter hides them.

## Limits

- Only regular classes. Exams, one-off room bookings and events are not in these timetables, so "free" means "no class scheduled".
- Rooms that never host a class do not appear.
- If a degree is missing, add its Fénix slug (the part after `/degrees/`) to `scraper/seeds.txt`.
- Fénix shows Lisbon wall-clock times; the site uses them as-is.
