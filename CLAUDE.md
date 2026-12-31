# 法鬥的院子

- Vite、TypeScript、Three.js。介面、註解、commit 用繁體中文，commit 開頭加版本號。
- 照規格分階段做，做完一個階段就部署並停下來等使用者試，說「繼續」才做下一個。
- 數值放 `src/config.ts`，版本號只改 `src/version.ts`，`npm run build` 會更新 CHANGELOG.md。
- 加狗的動作：在 `src/dog/states.ts` 多寫一個 State，只設定目標姿勢，彈簧會負責平順接過去。要有按鈕就在 `ACTIONS` 加一筆同名的。State 的記憶寫在 `createStates` 裡面，兩隻狗才不會共用。腳的位置用 `Rig.feet`。
- 會移動的狀態每格呼叫 `w.walk.goTo` 或 `face`，沒叫就會停。腳踩下去就釘住，不要直接改 `root.position`。坐姿、趴姿疊在底下（`src/dog/sit.ts`、`lie.ts`），可以坐著做的狀態要寫 `sit: true`。
- 院子裡會擋路的東西搬家，要一起改 `src/yard/solids.ts`（球的碰撞和狗的繞路都看它）。
- 下面點開的按鈕（`.tray`）固定一排，不准折行，才不會擋到狗。放不下就左右滑。
- 聲音由使用者自己錄，不要放合成的或預設的音檔。加一種聲音：`src/audio/index.ts` 的 `SLOTS` 加一筆，State 用 `e.say` 叫它播，或在 `update` 寫。
- 加食物：`src/food/models.ts` 的 `FOODS` 加一筆。
- 加一個要換場景的玩法：在 `src/trip/` 寫一個 `Stage`，`Outing` 會負責換場、鏡頭、影子和回院子。障礙賽加一關：`src/trip/arena.ts` 的 `COURSES` 加一筆。
- 出門時狗聽 `cmd.script`，`walk.free` 會關掉院子的碰撞；回院子一定要關回來（`Outing.home` 有做）。
- 狗可能有兩隻：用 `dogs` 跑迴圈，球看 `ball.owner` 是誰咬的。
- 換了 three 的版本要檢查 `src/yard/light.ts`：狗的影子是改 shader 接進去的。
- `@mediapipe/tasks-vision` 鎖在 0.10.21，新版會往外傳紀錄。換版本時 `public/mediapipe/` 的 wasm 要一起換。
- 測試用的人臉照片和法鬥參考照不要放進 repo。
