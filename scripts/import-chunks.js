// chunk_0001~0017.json을 서버 API로 전송하여 프로필 매칭
const fs = require("fs");
const path = require("path");

const BASE_URL = "http://localhost:3000/api/import-profiles";
const DOWNLOADS = "C:/Users/LG/Downloads";
const BATCH_SIZE = 500; // 한 번에 보내는 인원 수

async function main() {
  let totalMatched = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;

  for (let i = 1; i <= 17; i++) {
    const filename = `chunk_${String(i).padStart(4, "0")}.json`;
    const filepath = path.join(DOWNLOADS, filename);

    if (!fs.existsSync(filepath)) {
      console.log(`[${filename}] 파일 없음 — 건너뜀`);
      continue;
    }

    const data = JSON.parse(fs.readFileSync(filepath, "utf-8"));
    console.log(`[${filename}] ${data.length}명 로드`);

    // BATCH_SIZE 단위로 분할 전송
    for (let j = 0; j < data.length; j += BATCH_SIZE) {
      const batch = data.slice(j, j + BATCH_SIZE);
      try {
        const res = await fetch(BASE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batch),
        });
        const result = await res.json();
        totalMatched += result.matched ?? 0;
        totalUpdated += result.updated ?? 0;
        totalSkipped += result.skipped ?? 0;

        if (result.matched > 0) {
          console.log(`  배치 ${Math.floor(j / BATCH_SIZE) + 1}: 매칭 ${result.matched} / 업데이트 ${result.updated} / 스킵 ${result.skipped}`);
        }
      } catch (e) {
        console.log(`  배치 ${Math.floor(j / BATCH_SIZE) + 1}: 에러 — ${e.message}`);
      }
    }
  }

  console.log("\n=== 완료 ===");
  console.log(`매칭: ${totalMatched}명`);
  console.log(`업데이트: ${totalUpdated}명`);
  console.log(`스킵(DB에 없음): ${totalSkipped}명`);
}

main();
