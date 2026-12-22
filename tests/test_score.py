# Run with: pytest
from csfinder.score import rank_schools

cheap_weak = {"name": "Cheap U", "avgNetPrice": 5000, "graduationRate": 0.3, "retentionRate": 0.5}
pricy_strong = {"name": "Fancy U", "avgNetPrice": 40000, "graduationRate": 0.95, "retentionRate": 0.97}


def test_cost_focused_weights_put_the_cheaper_school_first():
    ranked = rank_schools([pricy_strong, cheap_weak], {"cost": 90, "reputation": 10})
    assert ranked[0]["name"] == "Cheap U"


def test_reputation_focused_weights_put_the_stronger_school_first():
    ranked = rank_schools([cheap_weak, pricy_strong], {"cost": 10, "reputation": 90})
    assert ranked[0]["name"] == "Fancy U"


def test_weights_do_not_need_to_add_up_to_100():
    a = rank_schools([cheap_weak, pricy_strong], {"cost": 1, "reputation": 1})
    b = rank_schools([cheap_weak, pricy_strong], {"cost": 50, "reputation": 50})
    assert [s["score"] for s in a] == [s["score"] for s in b]


def test_a_school_missing_its_price_does_not_beat_a_complete_one():
    no_price = {"name": "Mystery U", "graduationRate": 0.5, "retentionRate": 0.5}
    ranked = rank_schools([no_price, cheap_weak], {"cost": 100, "reputation": 0})
    assert ranked[0]["name"] == "Cheap U"


def test_empty_list_and_bad_weights_do_not_crash():
    assert rank_schools([]) == []
    assert len(rank_schools([cheap_weak], {"cost": "abc", "reputation": -5})) == 1


def test_same_price_everywhere_gives_everyone_full_cost_score():
    ranked = rank_schools([{"avgNetPrice": 9000}, {"avgNetPrice": 9000}])
    assert [s["costScore"] for s in ranked] == [100, 100]


def test_halves_round_up_like_the_website_expects():
    # Cost score here is exactly 0.5, which has to show as 50 and 100 + 0 = 50 overall.
    ranked = rank_schools([{"avgNetPrice": 0}, {"avgNetPrice": 10}, {"avgNetPrice": 5}], {"cost": 100, "reputation": 0})
    assert [s["costScore"] for s in ranked] == [100, 50, 0]
