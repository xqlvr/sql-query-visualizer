# SQL Query Visualizer

![License](https://img.shields.io/badge/License-MIT-blue.svg)
![HTML5](https://img.shields.io/badge/HTML5-Semantic-E34F26?logo=html5&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-Play_CDN-38B2AC?logo=tailwindcss&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla_ES6-F7DF1E?logo=javascript&logoColor=black)
![Responsive](https://img.shields.io/badge/Responsive-360px%2B-0aac23)
![Offline Ready](https://img.shields.io/badge/Mode-Offline_%2F_file%3A%2F%2F-b45309)

> **English:** An editorial SQL notebook and logical execution pipeline visualizer. Execute real in-memory queries across relational datasets (`customers`, `orders`, `products`) and step through `FROM` -> `JOIN` -> `WHERE` -> `GROUP BY` -> `SELECT` -> `ORDER BY` -> `LIMIT` snapshots.
>
> **Bahasa Indonesia:** Buku catatan SQL editorial dan visualisator pipeline eksekusi logis. Jalankan query relasional secara lokal pada dataset (`customers`, `orders`, `products`) lalu telusuri snapshot baris di tiap tahap `FROM` -> `JOIN` -> `WHERE` -> `GROUP BY` -> `SELECT` -> `ORDER BY` -> `LIMIT`.

---

## Preview / Showcase

- **Editorial Paper & Execution Timeline**: Ivory paper & terracotta notebook paired with a 7-stage interactive SQL logical execution timeline and live SVG relational schema graph.
- **Zero-Build & Dual Theme**: Works offline via `file://` with Light/Dark toggle, `Newsreader` + `JetBrains Mono` typography, and `tabular-nums` data tables.

## Features / Fitur Utama

### English
- **In-Memory Relational Query Engine**: Supports `SELECT`, `INNER`/`LEFT JOIN ... ON`, `WHERE` (`=`, `!=`, `>`, `<`, `AND`, `OR`, `LIKE`), `GROUP BY` (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`), `ORDER BY`, and `LIMIT`.
- **Stage-by-Stage Snapshot Inspector**: Click any execution step (`FROM`, `JOIN`, `WHERE`, `GROUP BY`, `SELECT`, `ORDER BY`, `LIMIT`) to see exact surviving rows and explanations.
- **Interactive SVG Relational Schema Map**: Highlights active tables and join paths directly from your SQL statement.
- **Cardinality Chart & Exports**: Chart.js bar chart tracking rows surviving each stage (with Table View toggle), CSV (UTF-8 BOM), JSON Import/Export, print-ready PDF (`@media print`), and Web Audio SFX.

### Bahasa Indonesia
- **Mesin Query Relasional In-Memory**: Mendukung `SELECT`, `INNER`/`LEFT JOIN ... ON`, `WHERE`, `GROUP BY` (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`), `ORDER BY`, dan `LIMIT`.
- **Inspektor Snapshot Tiap Tahap**: Klik tahap eksekusi mana saja untuk melihat data baris dan penjelasan logis di titik eksekusi tersebut.
- **Peta Skema Relasional SVG**: Menyorot tabel dan jalur `JOIN` aktif secara otomatis dari query SQL Anda.
- **Grafik Kardinalitas & Ekspor**: Grafik batang Chart.js (plus Table View aksesibel), ekspor CSV (UTF-8 BOM), Import/Export JSON, cetak PDF (`@media print`), dan efek suara Web Audio.

## How to Use / Cara Pakai

1. Double-click `index.html` to run directly in any browser (`file://`).
2. Pick a sample SQL preset or write your own query (`Ctrl+Enter` to run), then click steps along the Execution Pipeline Timeline.

## Tech Stack

- Semantic HTML5, Custom CSS Semantic Tokens (`styles.css`), Vanilla JavaScript (`app.js`)
- Tailwind CSS Play CDN, Lucide Icons (`0.475.0`), Chart.js (`4.4.3`), Web Audio API

## Project Structure

```text
sql-query-visualizer/
├── index.html      # Editorial notebook, schema SVG & timeline pipeline UI
├── styles.css      # Ivory paper & terracotta Light/Dark tokens & print rules
├── app.js          # SQL parser, relational executor, SVG diagram & chart logic
├── README.md       # Bilingual documentation (EN & ID)
└── .gitignore      # Standard ignore rules
```
