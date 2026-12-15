"""Offline validation of the local bank and recovery from incomplete downloads."""
from pathlib import Path
import runpy
import tempfile
from unittest.mock import patch

tools = Path(__file__).resolve().parent
audio = runpy.run_path(str(tools / "generate-audio.py"))
valid = audio["valid_mp3"]
bank = sorted((tools.parent / "audio" / "bank").glob("*.mp3"))
assert bank
for item in bank:
    content = item.read_bytes()
    assert valid(content), item.name
    assert not valid(content[:-1]), item.name
    assert not valid(content[:len(content)//2], 100), item.name

with tempfile.TemporaryDirectory() as folder:
    target = Path(folder) / "test.mp3"
    content = max(bank, key=lambda p: p.stat().st_size).read_bytes()
    target.write_bytes(content[:-1])
    job = ("sound-generation", {"duration_seconds": 1})
    with patch("urllib.request.urlopen") as mock:
        response = mock.return_value.__enter__.return_value
        response.headers.get_content_type.return_value = "audio/mpeg"
        response.read.return_value = content[:-2]
        def generate():
            return audio["generate"]("offline", "test", job, target.parent)[0]
        assert generate() == "error"
        assert target.read_bytes() == content[:-1]
        response.read.return_value = content
        assert generate() == "ok"
        assert target.read_bytes() == content
        assert generate() == "kept" and mock.call_count == 2
        assert list(target.parent.iterdir()) == [target]

print(f"PASS {len(bank)} local MP3 streams, failed download, retry and reuse (offline)")
