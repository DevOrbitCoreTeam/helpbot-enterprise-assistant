"""Generate selectable-text academic library reference PDFs."""

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PAGES = (
    (
        "Complexity Analysis",
        (
            "Big O describes how resource use grows with input size; constants and lower-order terms are omitted.",
            "Let n be the number of items and m the number of graph edges.",
            "Array indexing: O(1). Linear search: O(n).",
            "Binary search on sorted data: O(log n) time and O(1) extra space.",
            "Merge sort: O(n log n) time and O(n) auxiliary space.",
            "Quicksort: O(n log n) average time, O(n^2) worst-case time.",
            "A single loop over n items is O(n); nested independent loops are often O(n^2).",
            "For sequential phases, add costs and keep the dominant growth term.",
            "For recursive algorithms, write a recurrence and account for work per level.",
            "Choose an algorithm using both time and space needs, not asymptotic time alone.",
        ),
    ),
    (
        "Trees",
        (
            "A tree is a connected, acyclic structure of nodes and edges.",
            "The root has no parent; leaves have no children. Height is the longest root-to-leaf path.",
            "A binary search tree orders keys: left subtree keys are smaller, right subtree keys larger.",
            "BST search, insertion, and deletion take O(h), where h is the tree height.",
            "A balanced BST has height O(log n); a skewed BST can have height O(n).",
            "AVL trees keep subtree heights balanced and use rotations after updates.",
            "AVL search, insertion, and deletion are O(log n); rotations take O(1) each.",
            "Inorder traversal visits BST keys in sorted order; preorder visits parent first.",
            "Postorder visits children first. Each depth-first traversal takes O(n) time.",
            "Breadth-first traversal uses a queue and takes O(n) time and O(w) space,",
            "where w is the maximum number of nodes at any one level.",
        ),
    ),
    (
        "Shortest Paths",
        (
            "Represent a weighted graph with vertices V and edges E; store a parent per vertex to rebuild paths.",
            "For unweighted graphs, breadth-first search finds shortest paths in O(V + E) time.",
            "Dijkstra's algorithm requires non-negative edge weights.",
            "With adjacency lists and a binary heap, it runs in O((V + E) log V) time.",
            "Bellman-Ford supports negative edges and runs in O(VE) time.",
            "A further relaxation after V - 1 passes detects a reachable negative-weight cycle.",
            "Floyd-Warshall computes all-pairs shortest paths in O(V^3) time and O(V^2) space.",
            "Its dynamic-programming step allows each vertex in turn as an intermediate point.",
            "Use Dijkstra for a single source with non-negative weights; use Bellman-Ford when",
            "negative edges may occur; use Floyd-Warshall when all-pairs results are needed.",
            "A negative cycle means no finite shortest path exists for affected vertex pairs.",
        ),
    ),
)
OUTPUTS = (
    "campusdesk-api/data/library_pdfs/Algorithms_Reference_Guide.pdf",
    "campusdesk-api/data/library_pdfs/seed_algorithms_guide.pdf",
    "campusdesk-demo/backend/data/library_pdfs/seed_algorithms_guide.pdf",
)


def _pdf_text(value: str) -> bytes:
    escaped = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"({escaped}) Tj".encode("ascii")


def _make_pdf() -> bytes:
    objects: list[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"",  # Pages tree is filled after page objects are assigned.
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    page_ids: list[int] = []

    for title, lines in PAGES:
        page_id = len(objects) + 1
        content_id = page_id + 1
        page_ids.append(page_id)
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>".encode("ascii")
        )
        commands = ["BT", "/F1 18 Tf", "54 744 Td", _pdf_text(title).decode("ascii"), "/F1 10 Tf"]
        for line in lines:
            commands.extend(("0 -24 Td" if line == lines[0] else "0 -18 Td", _pdf_text(line).decode("ascii")))
        commands.append("ET")
        stream = "\n".join(commands).encode("ascii")
        objects.append(b"<< /Length " + str(len(stream)).encode("ascii") + b" >>\nstream\n" + stream + b"\nendstream")

    kids = " ".join(f"{page_id} 0 R" for page_id in page_ids)
    objects[1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")

    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for number, content in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode("ascii"))
        output.extend(content)
        output.extend(b"\nendobj\n")

    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode("ascii")
    )
    return bytes(output)


def main() -> None:
    pdf = _make_pdf()
    for relative_path in OUTPUTS:
        output_path = ROOT / relative_path
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf)
        print(f"Generated {relative_path}")


if __name__ == "__main__":
    main()
