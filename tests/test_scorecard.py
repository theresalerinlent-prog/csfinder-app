from csfinder.scorecard import to_school_row


def test_turns_a_scorecard_record_into_a_school_row():
    row = to_school_row(
        {
            "id": 123,
            "school.name": "Example University",
            "school.school_url": "www.example.edu",
            "school.ownership": 1,
            "school.online_only": 0,
            "latest.cost.avg_net_price.overall": 9000,
            "latest.completion.completion_rate_4yr_150nt": 0.61,
        },
        offers_online_cs=True,
    )
    assert row["unit_id"] == 123
    assert row["url"] == "https://www.example.edu"
    assert row["is_public"] is True
    assert row["online_only"] is False
    assert row["offers_online_cs"] is True
    assert row["avg_net_price"] == 9000
    assert row["graduation_rate"] == 0.61


def test_missing_numbers_stay_none_and_never_become_zero():
    row = to_school_row({"id": 1, "school.name": "Gap College", "latest.cost.tuition.in_state": None})
    assert row["tuition_in_state"] is None
    assert row["median_earnings"] is None
    assert row["url"] is None
