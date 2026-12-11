#!/usr/bin/env python3
"""Scrape every class timetable published on FCUL's Fénix and group it by room.

How it works
  1. Start from the degrees in seeds.txt.
  2. For each degree, read /degrees/<slug>/paginas-de-disciplinas to list its courses.
  3. For each course, read /courses/<slug> (to discover more degrees) and
     /courses/<slug>/horario, whose calendar holds every lesson with its room.
  4. Write site/data/schedule.json: rooms -> lessons, plus course names.

Only public pages are used; no login is needed. Standard library only.

Usage:  python3 scraper/scrape.py [--out site/data/schedule.json] [--workers 8]
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

BASE = "https://fenix.ciencias.ulisboa.pt"
HERE = os.path.dirname(os.path.abspath(__file__))
UA = "fcul-rooms-scraper (+https://github.com/; personal timetable index)"

RE_COURSE = re.compile(r"fenix\.ciencias\.ulisboa\.pt/courses/([a-z0-9\-]+)")
RE_DEGREE = re.compile(r"fenix\.ciencias\.ulisboa\.pt/degrees/([a-z0-9\-]+)")
RE_EVENTS = re.compile(r"events:\s*(\[[\s\S]*?\])\s*,?\s*\n")
RE_TITLE = re.compile(r"<title>([\s\S]*?)</title>", re.I)
RE_ROOM = re.compile(r"^\d+\.\d+\.\d+[A-Za-z]?$")


def fetch(path, tries=4):
    url = BASE + path
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "pt-PT,pt"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404):   # missing or login-only page: skip
                return None
            err = e
        except Exception as e:  # network hiccup
            err = e
        time.sleep(1.5 * (i + 1))
    print(f"  ! giving up on {url}: {err}", file=sys.stderr)
    return None


def read_seeds():
    with open(os.path.join(HERE, "seeds.txt"), encoding="utf-8") as f:
        return [l.strip() for l in f if l.strip() and not l.startswith("#")]


def degree_courses(slug):
    t = fetch(f"/degrees/{slug}/paginas-de-disciplinas")
    if not t:
        return slug, None, []
    m = RE_TITLE.search(t)
    name = html.unescape(m.group(1)).split("·")[-2].strip() if m and "·" in m.group(1) else slug
    return slug, name, sorted(set(RE_COURSE.findall(t)))


def course_info(slug):
    """Return (slug, name, degree slugs, lessons)."""
    home = fetch(f"/courses/{slug}") or ""
    degrees = sorted(set(RE_DEGREE.findall(home)))
    t = fetch(f"/courses/{slug}/horario")
    if not t:
        return slug, slug, degrees, []
    m = RE_TITLE.search(t)
    name = html.unescape(m.group(1)).split("·", 1)[-1].strip() if m else slug
    m = RE_EVENTS.search(t)
    lessons = []
    if m:
        try:
            events = json.loads(m.group(1))
        except json.JSONDecodeError:
            events = []
        for e in events:
            lines = [x.strip() for x in (e.get("title") or "").split("\n") if x.strip()]
            shift = lines[0] if lines else ""
            rooms = [x for x in lines[1:] if RE_ROOM.match(x)] or ([x for x in lines[1:]] if len(lines) > 1 else [])
            # Fénix labels wall-clock Lisbon time with a "Z"; keep it as local time.
            s, en = e.get("start", ""), e.get("end", "")
            if len(s) < 16 or len(en) < 16:
                continue
            lessons.append((s[:10], s[11:16], en[11:16], shift, rooms))
    return slug, name, degrees, lessons


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "..", "site", "data", "schedule.json"))
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()

    t0 = time.time()
    degrees = {}            # slug -> name
    queue = list(dict.fromkeys(read_seeds()))
    seen_deg = set(queue)
    courses = {}            # slug -> (name, degrees, lessons)

    with cf.ThreadPoolExecutor(a.workers) as ex:
        while queue:
            batch, queue = queue, []
            new_courses = set()
            for slug, name, cs in ex.map(degree_courses, batch):
                if name:
                    degrees[slug] = name
                new_courses.update(c for c in cs if c not in courses)
            print(f"degrees +{len(batch)} -> {len(new_courses)} new courses", file=sys.stderr)
            for slug, name, degs, lessons in ex.map(course_info, sorted(new_courses)):
                courses[slug] = (name, degs, lessons)
                for d in degs:
                    if d not in seen_deg:
                        seen_deg.add(d)
                        queue.append(d)

    # Build output
    course_list = sorted(courses)
    cidx = {c: i for i, c in enumerate(course_list)}
    rooms = {}
    no_room = 0
    for c in course_list:
        name, degs, lessons = courses[c]
        seen = set()
        for day, s, e, shift, rs in lessons:
            if not rs:
                no_room += 1
            for r in rs:
                k = (r, day, s, e, shift)
                if k in seen:
                    continue
                seen.add(k)
                rooms.setdefault(r, []).append([day, s, e, cidx[c], shift])
    for r in rooms:
        rooms[r].sort()

    if len(rooms) < 20:
        sys.exit(f"only {len(rooms)} rooms found; Fénix may have changed. Not overwriting the data.")

    out = {
        "generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "source": BASE,
        "repo": (os.environ.get("GITHUB_SERVER_URL", "https://github.com") + "/" + os.environ["GITHUB_REPOSITORY"])
                if os.environ.get("GITHUB_REPOSITORY") else None,
        "degrees": {s: n for s, n in sorted(degrees.items())},
        "courses": [{"n": courses[c][0], "s": c, "d": courses[c][1]} for c in course_list],
        "rooms": dict(sorted(rooms.items())),
    }
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(len(v) for v in rooms.values())
    print(f"done in {time.time()-t0:.0f}s: {len(degrees)} degrees, {len(courses)} courses, "
          f"{len(rooms)} rooms, {n} lessons ({no_room} without a room) -> {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
