# Attendance Proof Frontend

Next.js + Tailwind + ethers。支持两种模式：
- 本地（Hardhat 31337）：使用 `@fhevm/mock-utils@0.3.0-1` 与本地 FHEVM 节点交互
- 测试网（Sepolia 11155111）：使用 `@zama-fhe/relayer-sdk@^0.3.0-5`

## 安装
```
pnpm install
```

## 生成 ABI/地址映射
确保已经在 `../contracts` 完成部署（localhost 或 sepolia），然后在本目录执行：
```
pnpm genabi
```

## 开发启动
```
pnpm dev
```

打开 http://localhost:3000

## Relayer SDK 与 WASM
本项目按 FHEVM v0.9 要求，浏览器端通过 UMD 形式加载 Relayer SDK，并需要两个 WASM：
- `tfhe_bg.wasm`
- `kms_lib_bg.wasm`

步骤：
1) 从 CDN 拉取 UMD（可选，本地已提供回退路径）：
```
curl -o public/relayer-sdk-js.umd.cjs "https://cdn.zama.org/relayer-sdk-js/0.3.0-5/relayer-sdk-js.umd.cjs"
```
2) 复制 WASM 到 `public/`：
```
cp node_modules/@zama-fhe/relayer-sdk/dist/tfhe_bg.wasm public/
cp node_modules/@zama-fhe/relayer-sdk/dist/kms_lib_bg.wasm public/
```
3) 已在 `next.config.ts` 中添加 COOP/COEP 与 `.wasm` Content-Type 头。

## 使用说明
1. 连接钱包（右上角）
2. Create Session：输入 `sessionId/courseId/policyHash`（bytes32）
3. Submit Attendance：勾选 inArea / inTime，提交交易
4. My Attendance：获取句柄并解密
5. Aggregate：获取聚合句柄并（作为授课者）解密

注意：MVP 未集成地理围栏/时间窗的 ZK 电路，采用“前端本地校验 + FHE 输入证明”的方案。后续可扩展 ZK Verifier。


