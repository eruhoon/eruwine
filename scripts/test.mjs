import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseVersionTag, evaluateVersionBump, checkPackageVersionMatch } from './check-version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const TEMPLATE_DIR = path.join(ROOT_DIR, 'template');

let failures = 0;
let passed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ [FAIL] ${message}`);
    failures++;
  } else {
    console.log(`✅ [PASS] ${message}`);
    passed++;
  }
}

console.log('==================================================================');
console.log('Running Eruwine Framework Automated Validation Tests');
console.log('==================================================================');

// ==================================================================
// 1. Template Structure & Configuration Tests
// ==================================================================
console.log('--- Template Structure & Configuration Tests ---');

assert(fs.existsSync(path.join(TEMPLATE_DIR, 'eruwine.sh')), 'Master launcher script template (eruwine.sh) exists');
assert(fs.existsSync(path.join(TEMPLATE_DIR, 'eruwine')), 'Port directory template folder (eruwine) exists');

for (const subDir of ['bin', 'game', 'lib', 'wineprefix']) {
  const dirPath = path.join(TEMPLATE_DIR, 'eruwine', subDir);
  assert(fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory(), `Template subdirectory eruwine/${subDir}/ exists`);
}

const confPath = path.join(TEMPLATE_DIR, 'eruwine', 'port.conf');
assert(fs.existsSync(confPath), 'port.conf exists in template folder');

if (fs.existsSync(confPath)) {
  const confContent = fs.readFileSync(confPath, 'utf8');
  for (const key of ['GAME_NAME=', 'GAME_ID=', 'GAME_EXE=', 'GAME_EXES=', 'WINE_RENDERER=', 'LOCALE=', 'DLL_OVERRIDES=']) {
    assert(confContent.includes(key), `port.conf contains ${key}`);
  }
  assert(confContent.includes('WINE_PREFIX_NAME'), 'port.conf documents WINE_PREFIX_NAME override');
  assert(confContent.includes('WINEPREFIX_PATH'), 'port.conf documents WINEPREFIX_PATH override');
  assert(/WINE_RENDERER="(gl|vulkan)"/.test(confContent), 'port.conf sets a valid default WINE_RENDERER (gl or vulkan)');
}

const gptkPath = path.join(TEMPLATE_DIR, 'eruwine', 'keymap.gptk');
assert(fs.existsSync(gptkPath), 'keymap.gptk template file exists');
if (fs.existsSync(gptkPath)) {
  const gptkContent = fs.readFileSync(gptkPath, 'utf8');
  for (const binding of ['back =', 'start =', 'a =', 'b =']) {
    assert(gptkContent.includes(binding), `keymap.gptk defines "${binding}" binding`);
  }
}

// ==================================================================
// 2. Project Rules & Metadata Tests
// ==================================================================
console.log('--- Project Rules & Metadata Tests ---');

const geminiMdPath = path.join(ROOT_DIR, 'GEMINI.md');
assert(fs.existsSync(geminiMdPath), 'GEMINI.md project rules file exists');
if (fs.existsSync(geminiMdPath)) {
  const geminiContent = fs.readFileSync(geminiMdPath, 'utf8');
  assert(geminiContent.includes('Major.Minor.Patch.Revision'), 'GEMINI.md defines 4-part version rule');
  assert(geminiContent.includes('pnpm'), 'GEMINI.md defines pnpm package manager rule');
}

const pkgPath = path.join(ROOT_DIR, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const versionParts = pkg.version.split('.');
assert(versionParts.length === 4, `package.json version (${pkg.version}) uses 4-part Major.Minor.Patch.Revision format`);
assert(versionParts.every((part) => /^\d+$/.test(part)), `package.json version (${pkg.version}) parts are all numeric`);

// ==================================================================
// 3. Version Parser & Bump Qualification Unit Tests
// ==================================================================
console.log('--- Version Parser Unit Tests (parseVersionTag) ---');

const parsed4 = parseVersionTag('v0.2.3.0');
assert(
  parsed4 !== null && parsed4.major === 0 && parsed4.minor === 2 && parsed4.patch === 3 && parsed4.revision === 0,
  'parseVersionTag parses 4-part tag with v prefix (v0.2.3.0)'
);

const parsedNoV = parseVersionTag('1.4.2.9');
assert(
  parsedNoV !== null && parsedNoV.major === 1 && parsedNoV.minor === 4 && parsedNoV.patch === 2 && parsedNoV.revision === 9,
  'parseVersionTag parses 4-part tag without v prefix (1.4.2.9)'
);

const parsedRefs = parseVersionTag('refs/tags/v2.1.0.5');
assert(
  parsedRefs !== null && parsedRefs.major === 2 && parsedRefs.minor === 1 && parsedRefs.patch === 0 && parsedRefs.revision === 5,
  'parseVersionTag strips refs/tags/ prefix (refs/tags/v2.1.0.5)'
);

const parsed3 = parseVersionTag('v1.2.3');
assert(
  parsed3 !== null && parsed3.major === 1 && parsed3.minor === 2 && parsed3.patch === 3 && parsed3.revision === 0,
  'parseVersionTag parses 3-part tag with revision=0 (v1.2.3)'
);

const parsed2 = parseVersionTag('v1.2');
assert(
  parsed2 !== null && parsed2.major === 1 && parsed2.minor === 2 && parsed2.patch === 0 && parsed2.revision === 0,
  'parseVersionTag parses 2-part tag with patch=0, revision=0 (v1.2)'
);

for (const invalidTag of ['', null, undefined, 'invalid', 'v1', 'v1.2.3.4.5', 'v1.a.0.0']) {
  assert(parseVersionTag(invalidTag) === null, `parseVersionTag rejects invalid input (${String(invalidTag)})`);
}

console.log('--- Version Bump Qualification Tests (evaluateVersionBump) ---');

assert(evaluateVersionBump('v0.2.0.0', []).shouldBuild === true, 'Minor bump (v0.2.0.0) qualifies for build');
assert(evaluateVersionBump('v1.0.0.0', []).shouldBuild === true, 'Major bump (v1.0.0.0) qualifies for build');
assert(evaluateVersionBump('refs/tags/v0.4.0.0', ['v0.3.0.0']).shouldBuild === true, 'refs/tags/v0.4.0.0 qualifies over v0.3.0.0');
assert(evaluateVersionBump('v0.2.1.0', []).shouldBuild === false, 'Patch bump (v0.2.1.0) is correctly skipped');
assert(evaluateVersionBump('v0.2.0.1', []).shouldBuild === false, 'Revision bump (v0.2.0.1) is correctly skipped');
assert(evaluateVersionBump('not-a-tag', []).shouldBuild === false, 'Invalid tag format is rejected');

assert(
  evaluateVersionBump('v0.3.0.0', ['v0.2.0.0', 'v0.1.0.0']).shouldBuild === true,
  'v0.3.0.0 is higher than v0.2.0.0 and qualifies'
);
assert(
  evaluateVersionBump('v1.0.0.0', ['v0.9.5.2']).shouldBuild === true,
  'Major bump v1.0.0.0 qualifies over v0.9.5.2'
);
assert(
  evaluateVersionBump('v0.2.0.0', ['v0.3.0.0']).shouldBuild === false,
  'v0.2.0.0 is lower than v0.3.0.0 and is rejected'
);
assert(
  evaluateVersionBump('v0.3.0.0', ['v0.1.0.0', 'v0.4.0.0', 'v0.2.0.0']).shouldBuild === false,
  'v0.3.0.0 is rejected when unordered tags contain v0.4.0.0'
);
assert(
  evaluateVersionBump('v0.2.0.0', ['v0.2.1.0']).shouldBuild === false,
  'v0.2.0.0 is rejected when v0.2.1.0 already exists (same Minor)'
);

console.log('--- Package Version Consistency Tests (checkPackageVersionMatch) ---');

assert(checkPackageVersionMatch('v0.2.3.0', '0.2.3.0').matches === true, 'Tag v0.2.3.0 matches package.json version 0.2.3.0');
assert(checkPackageVersionMatch('refs/tags/v0.2.3.0', '0.2.3.0').matches === true, 'Tag refs/tags/v0.2.3.0 matches 0.2.3.0');
assert(checkPackageVersionMatch(' v0.2.3.0 ', ' 0.2.3.0 ').matches === true, 'Whitespace around tag and version is trimmed');
assert(checkPackageVersionMatch('v0.3.0.0', '0.2.3.0').matches === false, 'Tag v0.3.0.0 mismatch with 0.2.3.0 is detected');
assert(checkPackageVersionMatch('', '0.2.3.0').matches === false, 'Empty tag mismatch is detected');

// ==================================================================
// 4. Runtime Template Integrity & Invariant Tests
// ==================================================================
console.log('--- Runtime Template Integrity Tests ---');

const lfTargets = [
  path.join(TEMPLATE_DIR, 'eruwine.sh'),
  path.join(TEMPLATE_DIR, 'eruwine', 'port.conf'),
  path.join(TEMPLATE_DIR, 'eruwine', 'keymap.gptk'),
];
for (const filePath of lfTargets) {
  const relPath = path.relative(ROOT_DIR, filePath);
  const content = fs.readFileSync(filePath, 'utf8');
  assert(!content.includes('\r\n'), `${relPath} uses LF line endings (no CRLF)`);
}

const eruwineShContent = fs.readFileSync(path.join(TEMPLATE_DIR, 'eruwine.sh'), 'utf8');
assert(eruwineShContent.includes('export WINEPREFIX="$GAMEDIR/wineprefix"'), 'eruwine.sh defaults WINEPREFIX to portable $GAMEDIR/wineprefix');
assert(eruwineShContent.includes('rm -f "$WINEPREFIX/dosdevices/z:"'), 'eruwine.sh removes dosdevices/z: to prevent infinite recursion');
assert(eruwineShContent.includes('ln -sfn "$GAMEDIR/game" "$WINEPREFIX/dosdevices/d:"'), 'eruwine.sh maps dosdevices/d: to $GAMEDIR/game');
assert(eruwineShContent.includes('trap cleanup EXIT INT TERM'), 'eruwine.sh registers cleanup trap on EXIT INT TERM');

// ==================================================================
// 5. Bash Syntax & Sandboxed Runtime Behavior Tests
// ==================================================================
console.log('--- Bash Syntax & Sandboxed Runtime Tests ---');

let bashAvailable = false;
try {
  execSync('bash -c "exit 0"', { stdio: 'ignore' });
  bashAvailable = true;
} catch {
  bashAvailable = false;
}

if (bashAvailable) {
  // Run syntax checks + sandboxed behavioral tests in a single bash invocation for speed
  const bashScript = `
set -u
FAIL=0
pass() { echo "PASS:$1"; }
fail() { echo "FAIL:$1"; FAIL=1; }

if bash -n template/eruwine.sh 2>/dev/null; then
  pass "eruwine.sh passes bash -n syntax check"
else
  fail "eruwine.sh failed bash -n syntax check"
fi

if bash -n template/eruwine/port.conf 2>/dev/null; then
  pass "port.conf passes bash -n syntax check"
else
  fail "port.conf failed bash -n syntax check"
fi

TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "$TMP_ROOT"' EXIT

MOCK_BIN="$TMP_ROOT/mockbin"
mkdir -p "$MOCK_BIN"

cat << 'EOF' > "$MOCK_BIN/wine"
#!/bin/bash
if [ "$1" = "wineboot" ]; then
  mkdir -p "$WINEPREFIX/drive_c/windows/syswow64" "$WINEPREFIX/dosdevices"
  exit 0
fi
{
  echo "EXE=$1"
  echo "PWD=$PWD"
  echo "WINEPREFIX=$WINEPREFIX"
  echo "WINEDLLOVERRIDES=\${WINEDLLOVERRIDES:-}"
  echo "MESA_LOADER_DRIVER_OVERRIDE=\${MESA_LOADER_DRIVER_OVERRIDE:-}"
} > "$ERUWINE_TEST_OUT"
exit 0
EOF
chmod +x "$MOCK_BIN/wine"

cat << 'EOF' > "$MOCK_BIN/wineserver"
#!/bin/bash
exit 0
EOF
chmod +x "$MOCK_BIN/wineserver"

cat << 'EOF' > "$MOCK_BIN/killall"
#!/bin/bash
exit 0
EOF
chmod +x "$MOCK_BIN/killall"

# --- Case 1: Portable wineprefix + GL renderer + z: removal + user.reg awk patching ---
PORT1="$TMP_ROOT/port1"
mkdir -p "$PORT1/eruwine/game" "$PORT1/eruwine/wineprefix/drive_c" "$PORT1/eruwine/wineprefix/dosdevices"
cp template/eruwine.sh "$PORT1/eruwine.sh"
chmod +x "$PORT1/eruwine.sh"
: > "$PORT1/eruwine/game/game.exe"
ln -s / "$PORT1/eruwine/wineprefix/dosdevices/z:"

cat << 'EOF' > "$PORT1/eruwine/port.conf"
GAME_NAME="Test Game"
GAME_EXE="game.exe"
WINE_RENDERER="gl"
EOF

cat << 'EOF' > "$PORT1/eruwine/wineprefix/user.reg"
WINE REGISTRY Version 2

[Software\\\\Wine\\\\Direct3D] 1700000000
"renderer"="vulkan"

[Software\\\\Wine\\\\Fonts] 1700000000
"LogPixels"=dword:00000060

[Software\\\\Wine\\\\Drivers] 1700000000
"Audio"="alsa"
EOF

OUT1="$TMP_ROOT/out1.env"
PATH="$MOCK_BIN:$PATH" ERUWINE_TEST_OUT="$OUT1" "$PORT1/eruwine.sh" >/dev/null 2>&1
RC1=$?

if [ "$RC1" -eq 0 ]; then
  pass "Case 1: eruwine.sh exits 0 on valid port"
else
  fail "Case 1: eruwine.sh exited with $RC1"
fi

if [ -f "$OUT1" ] && grep -q "^EXE=game.exe$" "$OUT1" && grep -q "^WINEPREFIX=$PORT1/eruwine/wineprefix$" "$OUT1"; then
  pass "Case 1: launches game.exe with default portable wineprefix"
else
  fail "Case 1: unexpected wine invocation or WINEPREFIX"
fi

if [ -f "$OUT1" ] && grep -q "^MESA_LOADER_DRIVER_OVERRIDE=panfrost$" "$OUT1" && grep -q "^WINEDLLOVERRIDES=d3d9=builtin;" "$OUT1"; then
  pass "Case 1: gl renderer sets panfrost override and d3d9=builtin"
else
  fail "Case 1: gl renderer env vars missing"
fi

if [ ! -e "$PORT1/eruwine/wineprefix/dosdevices/z:" ] && [ ! -L "$PORT1/eruwine/wineprefix/dosdevices/z:" ]; then
  pass "Case 1: dosdevices/z: symlink removed"
else
  fail "Case 1: dosdevices/z: still exists"
fi

if [ -L "$PORT1/eruwine/wineprefix/dosdevices/d:" ]; then
  pass "Case 1: dosdevices/d: symlink created"
else
  fail "Case 1: dosdevices/d: symlink missing"
fi

if grep -qF 'Software\\\\Wine\\\\Fonts' "$PORT1/eruwine/wineprefix/user.reg" && \
   grep -qF '"renderer"="gl"' "$PORT1/eruwine/wineprefix/user.reg" && \
   ! grep -qF '"renderer"="vulkan"' "$PORT1/eruwine/wineprefix/user.reg" && \
   grep -qF '"Audio"="pulse"' "$PORT1/eruwine/wineprefix/user.reg"; then
  pass "Case 1: user.reg awk patch updates Direct3D/Drivers while preserving Fonts"
else
  fail "Case 1: user.reg awk patch corrupted or incomplete"
fi

# --- Case 2: GAME_EXES fallback + vulkan renderer + WINE_PREFIX_NAME override ---
PORT2="$TMP_ROOT/port2"
mkdir -p "$PORT2/eruwine/game"
cp template/eruwine.sh "$PORT2/eruwine.sh"
chmod +x "$PORT2/eruwine.sh"
: > "$PORT2/eruwine/game/launch.exe"

cat << 'EOF' > "$PORT2/eruwine/port.conf"
GAME_NAME="Vulkan Fallback"
GAME_EXE="missing.exe"
GAME_EXES=("also_missing.exe" "launch.exe")
WINE_RENDERER="vulkan"
WINE_PREFIX_NAME="shared_test_prefix"
EOF

OUT2="$TMP_ROOT/out2.env"
PATH="$MOCK_BIN:$PATH" ERUWINE_TEST_OUT="$OUT2" "$PORT2/eruwine.sh" >/dev/null 2>&1
RC2=$?

if [ "$RC2" -eq 0 ] && [ -f "$OUT2" ] && grep -q "^EXE=launch.exe$" "$OUT2"; then
  pass "Case 2: GAME_EXES fallback selects launch.exe"
else
  fail "Case 2: GAME_EXES fallback failed (rc=$RC2)"
fi

if [ -f "$OUT2" ] && grep -q "^WINEPREFIX=/storage/eruwine-prefixes/shared_test_prefix$" "$OUT2"; then
  pass "Case 2: WINE_PREFIX_NAME overrides WINEPREFIX to /storage/eruwine-prefixes/"
else
  fail "Case 2: WINE_PREFIX_NAME override failed"
fi

if [ -f "$OUT2" ] && grep -q "^MESA_LOADER_DRIVER_OVERRIDE=$" "$OUT2" && ! grep -q "^WINEDLLOVERRIDES=d3d9=builtin;" "$OUT2"; then
  pass "Case 2: vulkan renderer skips panfrost and d3d9=builtin overrides"
else
  fail "Case 2: vulkan renderer leaked gl overrides"
fi

# --- Case 3: Auto-discovery with spaces in filename + WINEPREFIX_PATH override ---
PORT3="$TMP_ROOT/port3"
mkdir -p "$PORT3/eruwine/game" "$TMP_ROOT/abs_prefix/drive_c"
cp template/eruwine.sh "$PORT3/eruwine.sh"
chmod +x "$PORT3/eruwine.sh"
: > "$PORT3/eruwine/game/My Game.exe"

cat << EOF > "$PORT3/eruwine/port.conf"
GAME_NAME="Space Auto"
WINEPREFIX_PATH="$TMP_ROOT/abs_prefix"
EOF

OUT3="$TMP_ROOT/out3.env"
PATH="$MOCK_BIN:$PATH" ERUWINE_TEST_OUT="$OUT3" "$PORT3/eruwine.sh" >/dev/null 2>&1
RC3=$?

if [ "$RC3" -eq 0 ] && [ -f "$OUT3" ] && grep -q "^EXE=My Game.exe$" "$OUT3" && grep -q "^WINEPREFIX=$TMP_ROOT/abs_prefix$" "$OUT3"; then
  pass "Case 3: auto-discovers exe with spaces and honors WINEPREFIX_PATH"
else
  fail "Case 3: auto-discovery or WINEPREFIX_PATH failed (rc=$RC3)"
fi

# --- Case 4: Missing executable exits non-zero with error log ---
PORT4="$TMP_ROOT/port4"
mkdir -p "$PORT4/eruwine/game"
cp template/eruwine.sh "$PORT4/eruwine.sh"
chmod +x "$PORT4/eruwine.sh"

LOG4="$(PATH="$MOCK_BIN:$PATH" "$PORT4/eruwine.sh" 2>&1)"
RC4=$?

if [ "$RC4" -eq 1 ] && echo "$LOG4" | grep -qF "No valid game executable found"; then
  pass "Case 4: missing executable exits with code 1 and logs error"
else
  fail "Case 4: missing executable handling failed (rc=$RC4)"
fi

exit $FAIL
`;

  try {
    const bashOutput = execSync('bash -s', {
      cwd: ROOT_DIR,
      input: bashScript,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    for (const line of bashOutput.split(/\r?\n/)) {
      if (line.startsWith('PASS:')) {
        assert(true, line.slice(5));
      } else if (line.startsWith('FAIL:')) {
        assert(false, line.slice(5));
      }
    }
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : '';
    for (const line of stdout.split(/\r?\n/)) {
      if (line.startsWith('PASS:')) {
        assert(true, line.slice(5));
      } else if (line.startsWith('FAIL:')) {
        assert(false, line.slice(5));
      }
    }
    if (!stdout.includes('FAIL:')) {
      assert(false, `Bash runtime test suite errored unexpectedly: ${err.message}`);
    }
  }
} else {
  console.log('ℹ️  [SKIP] bash not available in PATH; skipping bash syntax and sandboxed runtime tests');
}

console.log('------------------------------------------------------------------');
if (failures > 0) {
  console.error(`Test run failed: ${passed} passed, ${failures} failed.`);
  process.exit(1);
} else {
  console.log(`All ${passed} framework validation tests passed!`);
  process.exit(0);
}
