# after region.py: far forest blocks and coverage.bin.   python finish.py <out folder>
import sys, os; H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, os.path.join(H, 'gen')]
import forest_blocks as fb, coverage
o = os.path.abspath(sys.argv[1]); fb.TILES = os.path.join(o, 'forest', 'tiles'); fb.OUT = os.path.join(o, 'forest', 'blocks'); fb.main(); print(coverage.main(o))
