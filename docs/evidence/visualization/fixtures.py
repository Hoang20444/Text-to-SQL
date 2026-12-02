"""Independent, deliberately small fixtures for the browser chart evidence.

These cases live outside the runtime. They use the same aliases as the real SQL
so that the field mapping and rendering path are identical.
"""

FIXTURES = {
    "column": [
        {"category": name, "revenue": total}
        for name, total in [("Retail", 245), ("Wholesale", 138), ("Credit", -37), ("New", 0)]
    ],
    "line": [
        {"period": day, "revenue": value}
        for day, value in [
            ("2025-01-01", 50),
            ("2025-02-01", 80),
            ("2025-03-01", None),
            ("2025-04-01", 27),
            ("2025-05-01", 110),
        ]
    ],
    "pie": [
        {"category": name, "revenue": value}
        for name, value in [("North", 65), ("South", 23), ("West", 12), ("Unassigned", 0)]
    ],
    "donut": [
        {"category": name, "revenue": value}
        for name, value in [("Direct", "22.25"), ("Reseller", "55.50"), ("Affiliate", "22.25")]
    ],
    "area": [
        {"period": day, "usa": usa, "canada": ca, "france": fr}
        for day, usa, ca, fr in [
            ("2025-01-01", 40, 25, 10),
            ("2025-02-01", 29, 35, 40),
            ("2025-03-01", 17, 40, 43),
            ("2025-04-01", 45, 24, 33),
            ("2025-05-01", 53, 43, 15),
        ]
    ],
    "number": [{"revenue": "1250.50", "invoices": 32, "buyers": 17, "average_invoice": "39.08"}],
    "grouped-bar": [
        {"period": period, "category": group, "revenue": amount}
        for period, group, amount in [
            ("2025-01-01", "North", 10),
            ("2025-01-01", "West", 12),
            ("2025-02-01", "North", 16),
            ("2025-02-01", "South", 8),
            ("2025-03-01", "North", 0),
            ("2025-03-01", "West", 19),
            ("2025-03-01", "South", 21),
        ]
    ],
    "stacked-bar": [
        {"period": period, "category": group, "revenue": amount}
        for period, group, amount in [
            ("2025-01-01", "Retail", 25),
            ("2025-01-01", "Returns", -5),
            ("2025-02-01", "Retail", 23),
            ("2025-02-01", "Returns", -9),
            ("2025-03-01", "Retail", 38),
            ("2025-03-01", "Returns", -14),
        ]
    ],
    "scatter": [
        {"category": name, "media": media, "duration": duration, "bytes": size}
        for name, media, duration, size in [
            ("Studio A", "Studio", 2, 4.4),
            ("Live A", "Live", 2, 5.8),
            ("Studio B", "Studio", 3, 6.1),
            ("Live B", "Live", 3.5, 9.3),
            ("Studio C", "Studio", 4, 8.2),
            ("Live C", "Live", 5, 10.2),
        ]
    ],
    "histogram": [{"revenue": value} for value in [-4, -3, -2, -2, 0, 0, 0, 1, 4, 8, 8]],
    "heatmap": [
        {"period": month, "category": day, "revenue": value}
        for month, day, value in [
            ("01", "T2", 47),
            ("01", "T3", 0),
            ("01", "T4", None),
            ("02", "T2", 19),
            ("02", "T3", -35),
            ("02", "T4", 0),
            ("03", "T2", 15),
            ("03", "T4", 52),
        ]
    ],
    "bubble": [
        {"category": name, "duration": duration, "bytes": size, "tracks": count}
        for name, duration, size, count in [
            ("Jazz", 160, 4.3, 50),
            ("Rock", 270, 6.6, 110),
            ("World", 205, 4.8, 16),
            ("Speech", 90, 1.8, 4),
            ("Ambient", 390, 8.0, 30),
        ]
    ],
    "combo": [
        {"period": day, "revenue": value, "invoices": count}
        for day, value, count in [
            ("2025-01-01", 840, 21),
            ("2025-02-01", 730, 47),
            ("2025-03-01", 1500, 55),
            ("2025-04-01", 930, 34),
        ]
    ],
    "treemap": [
        {"category": parent, "media": leaf, "tracks": count}
        for parent, leaf, count in [
            ("Studio", "MP3", 100),
            ("Studio", "FLAC", 28),
            ("Studio", "WAV", 65),
            ("Live", "MP3", 22),
            ("Live", "FLAC", 10),
            ("Live", "AAC", 52),
            ("Other", "WAV", 6),
        ]
    ],
    "waterfall": [
        {"category": name, "change": value, "stage_order": position, "movement": movement}
        for name, value, position, movement in [
            ("Opening balance", 120, 1, "absolute"),
            ("New purchases", 29, 2, "relative"),
            ("Refunds", -37, 3, "relative"),
            ("Interim balance", None, 4, "total"),
            ("Final adjustment", -12, 5, "relative"),
            ("Closing balance", None, 6, "total"),
        ]
    ],
    "pareto": [
        {"category": name, "revenue": amount}
        for name, amount in [("Group D", 5), ("Group A", 63), ("Group C", 12), ("Group B", 20)]
    ],
    "box": [
        {"category": name, "revenue": value}
        for name, observations in [
            ("Online", [2, 3, 4, 4, 5, 6, 7, 38]),
            ("Store", [4, 6, 7, 8, 9, 10, 11, 13]),
            ("Reseller", [0, 2, 3, 7, 9, 13, 16, 20]),
        ]
        for value in observations
    ],
    "funnel": [
        {"category": name, "stage_order": position, "buyers": count}
        for name, position, count in [
            ("Paid", 3, 132),
            ("Visited", 1, 440),
            ("Added to cart", 2, 195),
            ("Repeat order", 4, 37),
        ]
    ],
    "bump": [
        {"period": period, "category": country, "revenue": value}
        for period, west, east, north, south in [
            ("2021-01-01", 150, 110, 90, 75),
            ("2022-01-01", 130, 160, 100, 110),
            ("2023-01-01", 160, 130, 140, 160),
            ("2024-01-01", 145, 170, 180, 112),
            ("2025-01-01", 155, 170, 162, 150),
        ]
        for country, value in [("West", west), ("East", east), ("North", north), ("South", south)]
    ],
    "candlestick": [
        {"period": day, "open": opening, "high": high, "low": low, "close": close, "volume": vol}
        for day, opening, high, low, close, vol in [
            ("2025-01-02", 121, 127, 119, 126, 1300),
            ("2025-01-03", 125, 129, 122, 123, 1600),
            ("2025-01-06", 122, 126, 120, 122, 900),
            ("2025-01-07", 123, 132, 122, 129, 2200),
            ("2025-01-08", 129, 133, 125, 131, 1500),
            ("2025-01-09", 132, 134, 126, 127, 2400),
            ("2025-01-10", 128, 132, 124, 131, 1700),
        ]
    ],
    "anomaly": [
        {"period": f"2025-01-{day:02}", "revenue": amount}
        for day, amount in enumerate([10, 11, 9, 10, 17, 12, 75, 12, 13, 9, 10, -28], 1)
    ],
    "calendar": [
        {"period": day, "revenue": amount}
        for day, amount in [
            ("2024-01-01", 2),
            ("2024-02-28", 12),
            ("2024-02-29", 35),
            ("2024-03-01", None),
            ("2024-06-15", 19),
            ("2024-12-31", 7),
            ("2025-01-01", 0),
            ("2025-05-06", 22),
            ("2025-05-07", 19),
            ("2025-06-01", 55),
        ]
    ],
}
