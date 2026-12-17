from datetime import date

from ai_service.hours import closed_note, open_during, weekly

MONDAY = date(2027, 5, 10)
SATURDAY = date(2027, 5, 15)
TUESDAY = date(2027, 5, 11)


def at(text):
    h, m = text.split(":")
    return int(h) * 60 + int(m)


def test_common_forms_are_read():
    assert weekly("24/7")[0] == [(0, 1440)]
    week = weekly("Mo-Fr 09:00-18:00; Sa 10:00-14:00,16:00-20:00")
    assert week[0] == [(540, 1080)] and week[5] == [(600, 840), (960, 1200)] and 6 not in week
    assert weekly("10:00-22:00")[6] == [(600, 1320)]
    assert weekly("Tu-Su 09:00-19:00; Mo off")[0] == []
    assert set(weekly("Fr-Mo 18:00-23:00")) == {4, 5, 6, 0}


def test_open_or_closed_at_a_time():
    museum = "Tu-Su 09:00-19:00; Mo off"
    assert open_during(museum, MONDAY, at("10:00"), at("11:30")) is False
    assert open_during(museum, TUESDAY, at("10:00"), at("11:30")) is True
    assert open_during(museum, TUESDAY, at("18:30"), at("19:30")) is False
    # Days the rules do not mention are closed.
    assert open_during("Mo-Fr 12:00-15:00", SATURDAY, at("12:30"), at("13:30")) is False
    # Hours past midnight belong to the evening before.
    bar = "Mo-Su 18:00-02:00"
    assert open_during(bar, SATURDAY, at("23:00"), at("23:59")) is True
    assert open_during(bar, SATURDAY, at("00:30"), at("01:30")) is True
    assert open_during(bar, SATURDAY, at("10:00"), at("11:00")) is False


def test_unknown_forms_are_never_called_closed():
    for spec in [
        None,
        "",
        "PH off",
        "Mo-Fr 09:00-17:00; PH off",
        "sunrise-sunset",
        "Apr-Oct 09:00-19:00",
        "by appointment",
    ]:
        assert open_during(spec, MONDAY, 600, 660) is None
        assert closed_note(spec, MONDAY, 600, 660) == ""


def test_the_note_names_the_day_and_the_listed_hours():
    note = closed_note("Tu-Su 09:00-19:00; Mo off", "2027-05-10", 600, 690)
    assert note.startswith("May be closed at this time on Monday")
    assert "Tu-Su 09:00-19:00; Mo off" in note and "Check before you go" in note
    assert closed_note("Tu-Su 09:00-19:00; Mo off", "2027-05-11", 600, 690) == ""
