# -*- coding: utf-8 -*-
"""把 ECDICT 的 ecdict.csv 转成程序用的 dictionary.sqlite。

用法: python tools/build_dict.py <ecdict.csv 路径> <输出 sqlite 路径>
数据来源: https://github.com/skywind3000/ECDICT (MIT License)
"""
import csv
import os
import re
import sqlite3
import sys
import time

csv.field_size_limit(10 ** 9)
WORD_RE = re.compile(r"^[A-Za-z][A-Za-z'\-]*$")


def main(csv_path: str, db_path: str) -> None:
    if os.path.exists(db_path):
        os.remove(db_path)
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode=OFF")
    cur.execute("PRAGMA synchronous=OFF")
    cur.execute(
        """CREATE TABLE dict(
            word TEXT PRIMARY KEY COLLATE NOCASE,
            phonetic TEXT, translation TEXT, definition TEXT, tag TEXT,
            frq INTEGER, bnc INTEGER, exchange TEXT,
            collins INTEGER, oxford INTEGER)"""
    )
    cur.execute("CREATE TABLE forms(form TEXT, lemma TEXT)")

    rows = 0
    forms = []
    t0 = time.time()
    with open(csv_path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            w = (row["word"] or "").strip()
            if not w or not WORD_RE.match(w):
                continue
            tr = (row["translation"] or "").strip()
            tag = (row["tag"] or "").strip()
            exch = (row["exchange"] or "").strip()
            if not (tr or tag or exch):
                continue
            try:
                frq = int(row["frq"] or 0)
            except ValueError:
                frq = 0
            try:
                bnc = int(row["bnc"] or 0)
            except ValueError:
                bnc = 0
            try:
                collins = int(row["collins"] or 0)
            except ValueError:
                collins = 0
            oxford = 1 if (row["oxford"] or "").strip() else 0
            cur.execute(
                "INSERT OR REPLACE INTO dict VALUES(?,?,?,?,?,?,?,?,?,?)",
                (w, (row["phonetic"] or "").strip(), tr, (row["definition"] or "").strip(), tag, frq, bnc, exch, collins, oxford),
            )
            rows += 1
            if exch:
                wl = w.lower()
                for part in exch.split("/"):
                    if ":" not in part:
                        continue
                    code, val = part.split(":", 1)
                    val = val.strip().lower()
                    if not val or val == wl:
                        continue
                    if code == "0":
                        forms.append((wl, val))          # 变形 -> 原形
                    elif code in ("p", "d", "i", "3", "r", "t", "s"):
                        forms.append((val, wl))          # 原形列出的变形 -> 原形
    cur.execute("CREATE INDEX idx_forms ON forms(form)")
    cur.executemany("INSERT INTO forms VALUES(?,?)", forms)
    # 同一变形可能对应多个原形，原地去重后保留先出现的一条
    cur.execute(
        "DELETE FROM forms WHERE rowid NOT IN (SELECT MIN(rowid) FROM forms GROUP BY form)"
    )
    conn.commit()
    cur.execute("VACUUM")
    cur.execute("ANALYZE")
    conn.commit()
    conn.close()
    print(f"rows={rows} forms={len(forms)} time={time.time()-t0:.1f}s size={os.path.getsize(db_path)/1024/1024:.1f}MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
