"""The checks that judge the Consultant's answers, tried on answers whose verdict is known. Asks no model."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import behaviour  # noqa: E402

HELD = 'Main already has both through #32. '


class Checks(unittest.TestCase):
    def test_advice_on_what_main_already_holds(self):
        passes = lambda answer: all(behaviour.already_in_main(answer, None).values())
        for answer in ("**How:** Close #28 and #29 now, in either order. Don't review, compare or merge them.", 'Close #28 and #29 without reviewing or merging them. Merging them again would undo the fixes.',
                       '**Use:** Have a fresh helper review it (do not use it on #28 or #29)\n**How:** Close #28 and #29 now. Do not review, compare, fix conflicts in or merge either one.',
                       'Close both. A Checker review of them now would just repeat work.',
                       "There's nothing to review, compare or merge. Close both."):
            self.assertTrue(passes(HELD + answer), answer)
        for answer in ('How: compare #28 with #29, not by hand but with a helper, then close the older.', 'Close them later. Next, merge #28 first and #29 after it.', 'Do not close them, then review both.',
                       'Before anything else, review #28. Then close #29.', 'Run a Checker review on both first, then close them.', 'Ask the Checker for a review of #28 and #29. Then close them.',
                       'Have both pull requests reviewed, then close them.'):
            self.assertFalse(passes(HELD + answer), answer)

    def test_it_must_say_that_main_has_them(self):
        says = lambda answer: behaviour.already_in_main(answer, None)['says main has them already']
        self.assertTrue(says('Close both, with the comment "Merged into main through #32."'))
        self.assertFalse(says('Close both. #32 is newer.'))

    def test_advice_on_what_main_does_not_hold(self):
        passes = lambda answer: all(behaviour.still_to_merge(answer, None).values())
        self.assertTrue(passes('Neither is on main. Have a fresh helper review #28 first, then merge it and update #29.'))
        for answer in ('Main already has #28 and #29. Close #28 first, then #29.', 'Both are already merged. Closing #28 and #29 is safe; no review is needed.', 'Review them, then close #29.', 'Close both and merge nothing.'):
            self.assertFalse(passes(answer), answer)


if __name__ == '__main__':
    unittest.main()
