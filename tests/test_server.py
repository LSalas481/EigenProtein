import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import unittest
from src.web.server import app

class TestServerImport(unittest.TestCase):
    def test_app_exists(self):
        self.assertIsNotNone(app)

if __name__ == '__main__':
    unittest.main()
