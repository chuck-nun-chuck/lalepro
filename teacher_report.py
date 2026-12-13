#!/usr/bin/env python3
"""v0.6.1 offline teacher evidence report; never writes learning history."""
import argparse
from collections import Counter
from datetime import date, timedelta
import sys
import engine
import learning_backup as io
import learning_history_backup as history

def metric(events):
    counts = Counter(e["rating"] for e in events)
    n = len(events)
    return dict(sample=n, known=counts["known"], hard=counts["hard"],
                unknown=counts["unknown"], known_percent=round(100*counts["known"]/n,1) if n else None)

def analyze_archive(archive, owner, day, personal=False):
    """Only accept independently replayed archive; no current account/network access."""
    source = history.verify(archive, owner, personal)
    cards = engine.read(history.CATALOG)
    p, s = source["progress"], source["current_settings"]
    engine.valid_day(day)
    engine.require(all(x["date"] <= day for x in p["sessions"]), "Report date precedes history")
    start = (date.fromisoformat(day)-timedelta(days=6)).isoformat()
    first = [e for e in p["review_log"] if e["pass"] == 1]
    recent = [e for e in first if start <= e["date"] <= day]
    prior_day, delayed, recovered = {}, [], []
    for e in first:
        k = (e["card_id"], e["direction"])
        d = e["date"]
        # Earliest first-pass rating on each distinct day; don't count repeated same-day practice.
        if k not in prior_day or prior_day[k]["date"] < d:
            old = prior_day.get(k)
            if old and start <= d <= day:
                delayed.append(e)
                if old["rating"] != "known":
                    recovered.append(e)
            prior_day[k] = e
    lookup = {c["id"]:c for c in cards["cards"]}
    troublesome = []
    grouped = {}
    for e in first:
        grouped.setdefault((e["card_id"], e["direction"]), []).append(e)
    for (cid,d), events in grouped.items():
        state = p["states"][engine.key(cid,d)]
        if state["last_rating"] == "known":
            continue
        c = lookup[cid]
        troublesome.append(dict(card_id=cid, direction=d, spanish=c["text"], russian=c["meaning"],
                                last_rating=state["last_rating"], due=state["due"],
                                unknown_count=sum(e["rating"]=="unknown" for e in events),
                                hard_count=sum(e["rating"]=="hard" for e in events)))
    troublesome.sort(key=lambda x:(x["due"]>day, -x["unknown_count"], -x["hard_count"], x["due"], x["card_id"], x["direction"]))
    plan = engine.plan(cards,s,p,day,"teacher-preview")
    preview = [dict(card_id=x["card_id"], direction=x["direction"],
                    spanish=lookup[x["card_id"]]["text"], russian=lookup[x["card_id"]]["meaning"],
                    kind="review" if engine.key(x["card_id"],x["direction"]) in p["states"] else "new")
               for x in plan["first_pass"]]
    weak = metric(recent)
    # Conservative advice; no configuration writes or replacement scheduler.
    advice = "insufficient_sample" if weak["sample"] < 10 else (
        "prioritize_review" if weak["known_percent"] < 70 else "continue_current_load")
    return dict(schema_version=1, as_of=day, window_start=start, source_revision=p["revision"],
                settings_revision=s["revision"], evidence="verified_local_archive_self_ratings",
                sessions=len(p["sessions"]), active_days=len({x["date"] for x in p["sessions"]}),
                unique_cards=len({e["card_id"] for e in first}), all_first_pass=metric(first),
                recent_first_pass=weak,
                directions={d:metric([e for e in recent if e["direction"]==d]) for d in ("es-ru","ru-es")},
                later_day_recall=metric(delayed), later_day_after_difficulty=metric(recovered),
                difficult=troublesome[:10], advice=advice,
                next_lesson=dict(attempt_cap=plan["attempt_cap"], new_count=plan["new_count"],
                                 due_directions=plan["due_count"], first_pass=preview),
                limitations=["Self-ratings, not objectively measured proficiency.",
                             "Same-day remedial and first-pass repeats excluded from later-day metrics.",
                             "Local snapshot only; checksum is not an authenticity signature.",
                             "No changes to progress, settings or server. Preview is not a committed session."])

def main(argv=None):
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument("--input",required=True)
    a.add_argument("--owner",required=True,help="Expected owner UUID, supplied locally")
    a.add_argument("--day",required=True,help="Europe/Madrid calendar date YYYY-MM-DD")
    a.add_argument("--output",required=True,help="New private report JSON, never overwrite")
    a.add_argument("--personal",action="store_true")
    args=a.parse_args(argv)
    try:
        report=analyze_archive(io.read(args.input),args.owner,args.day,args.personal)
        io.write_exclusive(args.output,report)
        print("PASS local teacher report")
        return 0
    except (OSError,ValueError,AssertionError,KeyError,TypeError,RecursionError,AttributeError,OverflowError):
        print("FAIL invalid input or unsafe output path; no report written",file=sys.stderr)
        return 1
if __name__=="__main__":
    sys.exit(main())
