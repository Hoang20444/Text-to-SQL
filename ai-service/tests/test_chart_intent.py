import pytest

from chart_intent import requested_chart_contract


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("Dựng lịch nhiệt cho năm nay", "calendar"),
        ("Render a calendar heatmap for the observed dates", "calendar"),
        ("Vẽ cột chồng theo tháng và khu vực", "stacked-bar"),
        ("Chọn Bump chart với số gốc của từng nhóm", "bump"),
        ("Previous question context: scatter plot\nFollow-up question: Vẽ phễu mua lại", "funnel"),
        ("Vẽ scatter và calendar heatmap", None),
        ("Xem số mẫu có tag 'bubble chart'", None),
    ],
)
def test_only_one_explicit_chart_contract(question, expected):
    result = requested_chart_contract(question)
    assert (result[0] if result else None) == expected


def test_chart_prompt_preserves_window_grain_and_original_rank_values():
    _, combo = requested_chart_contract("Vẽ cột kết hợp đường")
    _, bump = requested_chart_contract("Vẽ bump chart")
    assert "group first, then apply the window" in combo
    assert "original metric series" in bump
    assert "derives within-period ranks" in bump
