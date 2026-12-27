"""Runs every test, Node and Python, in groups side by side. Each group has its own port and its own folders.

    .venv/bin/python tests/all.py
"""
import os, re, subprocess, sys, time, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SLOW = ("test_cube_scan_reads",)  # goes first, so it does not end up last
sys.path.insert(0, str(HERE))


def names(suite):
    for t in suite:
        yield from names(t) if isinstance(t, unittest.TestSuite) else [t.id()]


found = list(names(unittest.TestLoader().discover(str(HERE))))
if any("_FailedTest" in n for n in found):
    sys.exit("A test file does not load: " + ", ".join(n for n in found if "_FailedTest" in n))
lab = sorted((n for n in found if n.startswith("test_lab.")), key=lambda n: not any(s in n for s in SLOW))
styled = [n for n in found if n.startswith("test_styled.")]
rest = [n for n in found if not n.startswith(("test_devices.", "test_lab.", "test_styled."))]
groups = [[n for n in found if n.startswith("test_devices.")], *(lab[i::4] for i in range(4)), styled, *(rest[i::3] for i in range(3))]
assert sorted(sum(groups, [])) == sorted(found)
started, port = time.time(), int(os.environ.get("ALIEN_TEST_PORT", 8451))
jobs = [subprocess.Popen(["node", "--test", "tests/"], cwd=HERE.parent, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)]
jobs += [subprocess.Popen([sys.executable, "-m", "unittest", *g], cwd=HERE, env={**os.environ, "ALIEN_TEST_PORT": str(port + i)}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for i, g in enumerate(groups)]
from concurrent.futures import ThreadPoolExecutor
outs = list(ThreadPoolExecutor(len(jobs)).map(lambda j: j.communicate()[0], jobs))
bad = 0
for j, out in zip(jobs, outs):
    ran = re.search(r"^. pass (\d+)", out, re.M) or re.search(r"^Ran (\d+)", out, re.M)
    skipped = re.search(r"skipped=(\d+)", out)
    if j.returncode:
        bad += 1; print(out[-6000:])
    print("FAILED" if j.returncode else "ok", (ran.group(1) if ran else "0") + " tests", "Node" if j is jobs[0] else "Python", f"({skipped.group(1)} skipped)" if skipped else "")
print(f"{len(found)} Python tests in all, {time.time() - started:.0f} s")
sys.exit(bool(bad))
