# 法鬥的院子

把朋友的頭裝到法鬥身上，然後在院子裡把他當狗養。

玩：https://shift67.github.io/frenchie/

## 現在能做什麼

- 換照片：自動把整顆頭摳出來，鼓成立體的頭裝到狗身上。找不到臉時可以自己對位
- 摸頭、摸下巴、摸背，三種反應不一樣
- 坐下、起來，坐著也可以摸
- 丟球：抓住下面的球往上滑。狗會繞過障礙追球，咬回來放在你面前
- 從狗身上開始滑是摸，從旁邊開始滑是轉鏡頭；兩指或滾輪縮放
- 放著不管，狗會自己閒晃、聞草、趴下、大力搖頭
- 聲音要自己錄、在設定裡匯入。沒有內建音檔，匯入的檔案只存在這台裝置

## 照片去哪了

哪裡都沒去。摳圖在瀏覽器裡做，結果存在這台裝置的 IndexedDB，按「拿掉照片」就刪掉。網頁的安全設定（CSP）也只准它連自己的網址。

## 開發

```
npm install
npm run dev      # 開發
npm run build    # 檢查型別、更新 CHANGELOG.md、建置
```

- 可以調的數值都在 `src/config.ts`，每個都寫了調高調低的差別
- 版本號只寫在 `src/version.ts`
- 推到 main 會自動部署
- 網址加 `?q=0` 到 `?q=4` 可以固定畫質（0 最好），加 `#test` 可以從 console 用 `game`

| 資料夾 | 內容 |
| --- | --- |
| `src/dog/` | 模型、骨架、狀態機、動作、摸到哪裡 |
| `src/face/` | 摳圖、鼓臉、儲存 |
| `src/yard/` | 院子和光線 |
| `src/ball/` | 球的物理、丟球模式 |
| `src/audio/` | 聲音的匯入、存檔、播放時機 |
| `src/camera/` | 鏡頭 |
| `src/ui/` | 按鈕、手勢、換照片流程 |
| `reference/` | 一開始的 3D 預覽，院子以它為準 |

## 用到的東西

- [Three.js](https://threejs.org/)，MIT
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) 0.10.21，Apache 2.0。`public/mediapipe/` 裡是它的 wasm 和兩個模型（selfie multiclass、BlazeFace short range）。**版本要鎖住**：1.x 會往外傳使用紀錄，跟「照片不外傳」的原則衝突，不要直接升級
- 狗、院子、假人臉都是程式畫的，沒有外部素材
