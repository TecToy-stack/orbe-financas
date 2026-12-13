# Guia de Geração e Atualização Android (`.apk`) — ORBE Finanças

- **App Name:** `ORBE Finanças`
- **Web Dir:** `dist`
- **Biometria Nativa:** `@aparajita/capacitor-biometric-auth` (`BiometricAuthNative` registrado em `MainActivity.java`)
- **Identificador interno de pacote Android (`applicationId`):** mantido intacto em `android/app/build.gradle` e `capacitor.config.ts` para garantir atualização direta por cima da versão já instalada no aparelho (sem conflito e sem desinstalar).

## 1. Atualização por cima no novo repositório GitHub (Fluxo Igual Loja)
O workflow `.github/workflows/build-android-apk.yml` gera o APK instalável no artifact **`orbe-financas-android-apk`** (`orbe-financas-android.apk`).

Para que cada nova compilação no novo repositório instale **por cima do aplicativo já instalado no celular sem perder usuário, PIN ou dados locais**:
1. **`versionCode` monotônico contínuo:** calculado automaticamente via bucket de tempo UTC (`(epoch_seconds - 1700000000) / 10`, com piso mínimo de `100000 + GITHUB_RUN_NUMBER * 10`). Assim, mesmo com o `GITHUB_RUN_NUMBER` reiniciando em `1` no novo repositório, o `versionCode` sempre será maior que o das compilações anteriores.
2. **Assinatura fixa via GitHub Secrets:** configure no novo repositório exatamente os mesmos 4 secrets da keystore usada anteriormente para que o Android aceite a instalação por cima igual à Play Store:
   - `ANDROID_KEYSTORE_BASE64`: arquivo `.keystore` / `.jks` em Base64 (linha única).
   - `ANDROID_KEYSTORE_PASSWORD`: senha do arquivo keystore (`storepass`).
   - `ANDROID_KEY_ALIAS`: alias da chave dentro da keystore (`alias`).
   - `ANDROID_KEY_PASSWORD`: senha da chave (`keypass`).
   - *(Fallback automático)*: caso os 4 secrets ainda não estejam configurados, o workflow usa a keystore debug em cache para não bloquear a geração do APK — porém, para atualizações contínuas entre repositórios sem risco de expiração de cache, utilize sempre os 4 secrets de release.

> No resumo de cada execução no GitHub Actions, o workflow exibe o **SHA-256 do certificado** usado na assinatura para você confirmar facilmente que a chave é idêntica à do APK instalado.

## 2. Como gerar a keystore (se for a primeira vez) e configurar os 4 Secrets no GitHub
1. Gere sua keystore fixa (apenas uma vez — guarde o arquivo `.keystore` e as senhas em local seguro):
   ```bash
   keytool -genkeypair -v \
     -keystore orbe-release.keystore \
     -alias orbe-key \
     -keyalg RSA \
     -keysize 2048 \
     -validity 10000 \
     -storetype PKCS12
   ```
   *(Se você já possui uma `.keystore` gerada no repositório anterior e já tem o app instalado com ela no celular, reutilize a **mesma** keystore e as mesmas credenciais nos secrets do novo repositório.)*
2. Converta a keystore para Base64 sem quebras de linha:
   - **Linux / macOS:**
     ```bash
     base64 -w 0 orbe-release.keystore                 # Linux
     base64 -i orbe-release.keystore | tr -d '\n'      # macOS
     ```
   - **Windows (PowerShell):**
     ```powershell
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("orbe-release.keystore")) | Set-Clipboard
     ```
3. No novo repositório do GitHub, acesse **Settings → Secrets and variables → Actions → New repository secret** e crie os 4 secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
4. Acesse **Actions → Build Android APK (ORBE Finanças) → Run workflow** (ou faça push na branch `main`/`master`) e baixe o artifact **`orbe-financas-android-apk`**.

## 3. Compilação local (opcional)
- Pré-requisitos: Node.js 22+, Java JDK 21 e Android Studio + Android SDK (API 24+).
- Debug local:
  ```bash
  npm install
  npm run android:debug-apk
  ```
- Release assinado localmente:
  ```bash
  export ANDROID_KEYSTORE_PATH="/caminho/orbe-release.keystore"
  export ANDROID_KEYSTORE_PASSWORD="SUA_SENHA_KEYSTORE"
  export ANDROID_KEY_ALIAS="orbe-key"
  export ANDROID_KEY_PASSWORD="SUA_SENHA_CHAVE"
  npm run android:release-apk
  ```
