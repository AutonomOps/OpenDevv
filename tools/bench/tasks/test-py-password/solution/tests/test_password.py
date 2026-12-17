# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from password import check_password

GOOD = "Tr0ub4dor&3x"


class AcceptedTest(unittest.TestCase):
    def test_a_password_meeting_every_rule_passes(self):
        self.assertEqual(check_password(GOOD), [])
        self.assertEqual(check_password("Correct-Horse-Battery-9"), [])

    def test_exactly_twelve_characters_is_long_enough(self):
        self.assertEqual(len(GOOD), 12)
        self.assertEqual(check_password(GOOD), [])
        self.assertEqual(check_password("Abcdefghij1!"), [])


class SingleRuleTest(unittest.TestCase):
    def test_length(self):
        self.assertEqual(check_password("Abcdefghi1!"), ["length"])

    def test_upper(self):
        self.assertEqual(check_password("abcdefghij1!"), ["upper"])

    def test_lower(self):
        self.assertEqual(check_password("ABCDEFGHIJ1!"), ["lower"])

    def test_digit(self):
        self.assertEqual(check_password("Abcdefghijk!"), ["digit"])
        self.assertEqual(check_password("ABCDEFabcdef!"), ["digit"])

    def test_symbol(self):
        self.assertEqual(check_password("Abcdefghijk1"), ["symbol"])

    def test_whitespace(self):
        self.assertEqual(check_password("Abcdef ghij1!"), ["whitespace"])
        self.assertEqual(check_password("Abcdef\tghij1!"), ["whitespace"])
        self.assertEqual(check_password("Abcdefghij1!\n"), ["whitespace"])

    def test_every_punctuation_character_is_a_symbol(self):
        for symbol in "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~":
            with self.subTest(symbol=symbol):
                self.assertEqual(check_password("Abcdefghij1" + symbol), [])


class SeveralRulesTest(unittest.TestCase):
    def test_a_space_is_not_a_symbol(self):
        self.assertEqual(check_password("Abcdef ghij1"), ["symbol", "whitespace"])

    def test_every_broken_rule_is_reported_in_order(self):
        self.assertEqual(check_password(""), ["length", "upper", "lower", "digit", "symbol"])
        self.assertEqual(check_password("abc def"), ["length", "upper", "digit", "symbol", "whitespace"])
        self.assertEqual(check_password("SHORT1!"), ["length", "lower"])


class TypeTest(unittest.TestCase):
    def test_non_strings_raise_type_error(self):
        for value in [None, 123456789012, b"Tr0ub4dor&3x", ["Tr0ub4dor&3x"]]:
            with self.subTest(value=value):
                with self.assertRaises(TypeError):
                    check_password(value)


if __name__ == "__main__":
    unittest.main()
