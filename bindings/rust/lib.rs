//! This crate provides C language support for the [tree-sitter] parsing library.
//!
//! Typically, you will use the [`LANGUAGE`] constant to add this language to a
//! tree-sitter [`Parser`], and then use the parser to parse some code:
//!
//! ```
//! let code = "int main(void) {\n    return 0;\n}\n";
//! let mut parser = tree_sitter::Parser::new();
//! let language = tree_sitter_c::LANGUAGE;
//! parser
//!     .set_language(&language.into())
//!     .expect("Error loading C parser");
//! let tree = parser.parse(code).unwrap();
//! assert!(!tree.root_node().has_error());
//! ```
//!
//! The parser uses the ABI of the WillBooster/tree-sitter generator, which upstream tree-sitter runtimes reject. Use
//! `willbooster-tree-sitter` in the range `>=56.0.0, <59.0.0`. This crate is tested with 56.0.0.
//!
//! [`Parser`]: https://docs.rs/willbooster-tree-sitter/56.0.0/tree_sitter/struct.Parser.html
//! [tree-sitter]: https://tree-sitter.github.io/

pub mod configuration;

use tree_sitter_language::LanguageFn;

unsafe extern "C" {
    fn tree_sitter_c() -> *const ();
}

/// The tree-sitter [`LanguageFn`] for this grammar.
pub const LANGUAGE: LanguageFn = unsafe { LanguageFn::from_raw(tree_sitter_c) };

/// The content of the [`node-types.json`] file for this grammar.
///
/// [`node-types.json`]: https://tree-sitter.github.io/tree-sitter/using-parsers/6-static-node-types
pub const NODE_TYPES: &str = include_str!("../../src/node-types.json");

#[cfg(test)]
mod tests {
    #[test]
    fn test_can_load_grammar() {
        let mut parser = tree_sitter::Parser::new();
        let language = tree_sitter::Language::from(super::LANGUAGE);
        assert_eq!(
            language.abi_version(),
            0x5742_0016,
            "Check the minimum Rust and npm runtime versions against the generated ABI"
        );
        parser
            .set_language(&language)
            .expect("Error loading C parser");
    }

    #[test]
    fn odd_utf16_input_reports_an_error_without_crashing() {
        for prefix in ["int value;\n", "/* λ */\nint value;\n"] {
            let mut source: Vec<u8> = prefix.encode_utf16().flat_map(u16::to_le_bytes).collect();
            source.push(b'#');
            unsafe {
                let parser = tree_sitter::ffi::ts_parser_new();
                assert!(tree_sitter::ffi::ts_parser_set_language(
                    parser,
                    super::tree_sitter_c().cast()
                ));
                let tree = tree_sitter::ffi::ts_parser_parse_string_encoding(
                    parser,
                    source.as_ptr().cast(),
                    source.len() as u32,
                    tree_sitter::ffi::TSInputEncodingUTF16LE,
                );
                assert!(!tree.is_null());
                let root = tree_sitter::ffi::ts_tree_root_node(tree);
                assert!(tree_sitter::ffi::ts_node_has_error(root));
                assert_eq!(
                    tree_sitter::ffi::ts_node_end_byte(root),
                    source.len() as u32
                );
                tree_sitter::ffi::ts_tree_delete(tree);
                tree_sitter::ffi::ts_parser_delete(parser);
            }
        }
    }

    #[test]
    fn invalid_utf8_in_strings_preserves_following_directives() {
        let cases: &[(&[u8], usize)] = &[
            (
                b"char *s = \"caf\xe9 /*\";\n#define VALUE 1\nint following = VALUE;\n/* end */\n",
                b"char *s = \"caf\xe9 /*\";\n".len(),
            ),
            (
                b"const char *u = \"caf\xe9 http://x\";\n#define VALUE 1\nint following = VALUE;\n",
                b"const char *u = \"caf\xe9 http://x\";\n".len(),
            ),
            (
                b"char c = 'a\xe9z';\n#define VALUE 1\nint following = VALUE;\n",
                b"char c = 'a\xe9z';\n".len(),
            ),
            (
                b"/* caf\xe9 \"unclosed */\n#define VALUE 1\nint following = VALUE;\n",
                b"/* caf\xe9 \"unclosed */\n".len(),
            ),
            (
                b"// caf\xe9 /*\n#define VALUE 1\nint following = VALUE;\n/* end */\n",
                b"// caf\xe9 /*\n".len(),
            ),
        ];
        let mut parser = tree_sitter::Parser::new();
        parser.set_language(&super::LANGUAGE.into()).unwrap();
        for &(source, expected_start) in cases {
            let tree = parser.parse(source).unwrap();
            let root = tree.root_node();
            assert!(root.has_error(), "{}", root.to_sexp());
            let definition = assert_definition_at(root, source, expected_start);
            assert!(!definition.has_error(), "{}", definition.to_sexp());
            let following = definition.next_named_sibling().unwrap();
            assert_eq!(following.kind(), "declaration");
            assert!(!following.has_error(), "{}", following.to_sexp());
        }
    }

    #[test]
    fn included_range_gaps_preserve_directive_positions() {
        for gap in ["x", "xx", "<%XXXXXXXX%>", "λ𐐀"] {
            let line_gap = format!("int before;\n{gap}\n#define VALUE 1\nint following = VALUE;\n");
            let first_end = "int before;\n".len();
            let second_start = first_end + gap.len() + 1;
            let kw_gap = format!("#define{gap} VALUE 1\nint following = VALUE;\n");
            let kw_end = "#define".len();
            let kw_rest = kw_end + gap.len();
            for (source, r0_end, r0_pt, r1_start, r1_pt, end_row, def_start, def_pt) in [
                (
                    &line_gap,
                    first_end,
                    (1, 0),
                    second_start,
                    (2, 0),
                    4,
                    second_start,
                    (2, 0),
                ),
                (
                    &kw_gap,
                    kw_end,
                    (0, kw_end),
                    kw_rest,
                    (0, kw_rest),
                    2,
                    0,
                    (0, 0),
                ),
            ] {
                let mut parser = tree_sitter::Parser::new();
                parser.set_language(&super::LANGUAGE.into()).unwrap();
                parser
                    .set_included_ranges(&[
                        tree_sitter::Range {
                            start_byte: 0,
                            end_byte: r0_end,
                            start_point: tree_sitter::Point::new(0, 0),
                            end_point: tree_sitter::Point::new(r0_pt.0, r0_pt.1),
                        },
                        tree_sitter::Range {
                            start_byte: r1_start,
                            end_byte: source.len(),
                            start_point: tree_sitter::Point::new(r1_pt.0, r1_pt.1),
                            end_point: tree_sitter::Point::new(end_row, 0),
                        },
                    ])
                    .unwrap();
                let tree = parser.parse(source).unwrap();
                let definition = assert_definition(&tree, source.as_bytes(), def_start);
                assert_eq!(
                    definition.start_position(),
                    tree_sitter::Point::new(def_pt.0, def_pt.1)
                );
                assert_eq!(
                    definition.end_position(),
                    tree_sitter::Point::new(def_pt.0 + 1, 0)
                );
            }
        }
    }

    #[test]
    fn custom_latin1_decoder_preserves_directive_positions() {
        struct Latin1;
        impl tree_sitter::Decode for Latin1 {
            fn decode(bytes: &[u8]) -> (i32, u32) {
                (i32::from(bytes[0]), 1)
            }
        }
        let source = b"/* caf\xe9 */\n#define VALUE 1\nint following = VALUE;\n";
        let mut parser = tree_sitter::Parser::new();
        parser.set_language(&super::LANGUAGE.into()).unwrap();
        let tree = parser
            .parse_custom_encoding::<Latin1, _, _>(&mut |byte, _| &source[byte..], None)
            .unwrap();
        assert_definition(&tree, source, b"/* caf\xe9 */\n".len());
    }

    #[test]
    fn final_offset_page_null_directives_advance_cleanly() {
        let snippet = b"  # /* comment */\n#define VALUE 1\nint following = VALUE;\n  #";
        let end = u32::MAX as usize;
        let start = end - snippet.len();
        let mut parser = tree_sitter::Parser::new();
        parser.set_language(&super::LANGUAGE.into()).unwrap();
        parser
            .set_included_ranges(&[tree_sitter::Range {
                start_byte: start,
                end_byte: end,
                start_point: tree_sitter::Point::new(0, 0),
                end_point: tree_sitter::Point::new(3, 3),
            }])
            .unwrap();
        let tree = parser
            .parse_with_options(
                &mut |byte, _| {
                    if byte >= start && byte < end {
                        &snippet[byte - start..]
                    } else {
                        b""
                    }
                },
                None,
            )
            .unwrap();
        let root = tree.root_node();
        assert!(!root.has_error(), "{}", root.to_sexp());
        let mut cursor = root.walk();
        let empty_count = root
            .named_children(&mut cursor)
            .filter(|node| node.kind() == "preproc_empty")
            .count();
        assert_eq!(empty_count, 2);
        let definition = root
            .named_children(&mut cursor)
            .find(|node| node.kind() == "preproc_def")
            .unwrap();
        assert_eq!(
            definition.start_byte(),
            start + b"  # /* comment */\n".len()
        );
    }

    fn assert_definition<'a>(
        tree: &'a tree_sitter::Tree,
        source: &[u8],
        start: usize,
    ) -> tree_sitter::Node<'a> {
        let root = tree.root_node();
        assert!(!root.has_error(), "{}", root.to_sexp());
        assert_definition_at(root, source, start)
    }

    fn assert_definition_at<'a>(
        root: tree_sitter::Node<'a>,
        source: &[u8],
        start: usize,
    ) -> tree_sitter::Node<'a> {
        assert_eq!(root.end_byte(), source.len());
        let mut cursor = root.walk();
        let definition = root
            .named_children(&mut cursor)
            .find(|node| node.kind() == "preproc_def")
            .unwrap();
        assert_eq!(definition.start_byte(), start);
        assert_eq!(
            definition
                .child_by_field_name("name")
                .unwrap()
                .utf8_text(source)
                .unwrap(),
            "VALUE"
        );
        definition
    }
}
