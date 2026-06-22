# Yu-Gi-Oh! UTR 收集手帳 (Yu-Gi-Oh! UTR Tracker)

> 專為遊戲王 UTR（Ultimate Rare）卡片收藏家打造的輕量化追蹤工具。

[![Live Demo](https://img.shields.io/badge/Live_Demo-Try_Here!-blue?style=for-the-badge&logo=github)](https://kangaroo-eggs.github.io/yugioh_utr-frontend/)

## Project Intro

遊戲王卡片版本眾多，要追蹤特定的 UTR 收藏進度與市場行情往往費時費力。本專案提供了一個乾淨、直覺的介面，讓玩家能輕鬆勾選已收藏的卡片，並即時查看日本知名卡店的最新收購價格，輕鬆掌握收藏價值的變動。

> **💡 補充：什麼是 UTR？**
> **UTR (Ultimate Rare)**，日文稱為「アルティメットレア」或俗稱「レリーフ」，中文譯為「浮雕」或「凸版」。這是一種卡面具有立體雕刻觸感的特殊稀有度，深受許多玩家喜愛。
> 
> **📚 延伸閱讀與參考資料：**
> * [巴哈姆特 - 遊戲王卡片稀有度介紹](https://forum.gamer.com.tw/C.php?bsn=725&snA=53841)
> * [日本玩家的 UTR 收藏心得 Blog 分享](http://houyoufordarkrow.blog.fc2.com/blog-entry-42.html)

---

## Features

- 🗂 **系統化瀏覽**：依照「期數 -> 卡包 -> 卡片」的層級分類，快速定位目標卡片。
- ☁️ **雲端與訪客雙模式**：提供免登入的本地暫存體驗；登入後自動將本地紀錄無縫同步至雲端（Firebase Realtime Database）。
- 💰 **即時行情追蹤**：整合後端爬蟲 API，即時獲取 [Otachu](https://otachu-akiba.com/2go/buying_price/【遊戯王】アルティメットレア買取表/) 卡店最新收購價，並支援 JPY/TWD 一鍵切換。
- 🔍 **快速檢索**：支援透過卡片名稱或編號進行精準搜尋。

---

## Screenshots

*(建議在這裡放 1~2 張首頁和收藏清單的截圖或 GIF)*
<!-- ![首頁截圖](./assets/screenshot-1.png) -->
<!-- ![搜尋功能截圖](./assets/screenshot-2.png) -->

---

## Developer Guide

如果您想在本地端運行此專案，或了解詳細的 API 規格、資料庫結構與前端架構，請參閱開發者文檔：

👉 **[DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md)**