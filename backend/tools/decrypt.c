/*
 * SecureVault Pro - Decryption Engine (decrypt.c)
 * ================================================
 * Native C executable for cyclical XOR byte-by-byte file decryption.
 * 
 * BCA Academic Principles Demonstrated:
 * - Symmetric cipher property: XOR encryption is its own inverse
 * - Binary file stream processing
 * - Buffered I/O for performance optimization
 * - Modulo-based array index cycling
 *
 * Usage: decrypt.exe <input_file> <output_file> <passkey>
 * Compile: gcc -o decrypt.exe decrypt.c
 *
 * Note: Due to XOR symmetry (A^K^K = A), this is algorithmically
 * identical to encrypt.c. Maintained as separate binary for clarity.
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define BUFFER_SIZE 4096

int main(int argc, char *argv[]) {
    FILE *input_fp = NULL;
    FILE *output_fp = NULL;
    unsigned char buffer[BUFFER_SIZE];
    size_t bytes_read = 0;
    size_t key_len = 0;
    size_t key_index = 0;
    size_t i = 0;
    size_t total_bytes = 0;

    /* Validate command-line arguments */
    if (argc != 4) {
        fprintf(stderr, "Usage: %s <encrypted_file> <output_file> <passkey>\n", argv[0]);
        return 1;
    }

    const char *input_path = argv[1];
    const char *output_path = argv[2];
    const char *passkey = argv[3];

    /* Validate passkey is not empty */
    key_len = strlen(passkey);
    if (key_len == 0) {
        fprintf(stderr, "Error: Passkey cannot be empty.\n");
        return 2;
    }

    /* Open encrypted input file in binary read mode */
    input_fp = fopen(input_path, "rb");
    if (input_fp == NULL) {
        fprintf(stderr, "Error: Cannot open encrypted file '%s'.\n", input_path);
        return 3;
    }

    /* Open output file for decrypted data in binary write mode */
    output_fp = fopen(output_path, "wb");
    if (output_fp == NULL) {
        fprintf(stderr, "Error: Cannot create output file '%s'.\n", output_path);
        fclose(input_fp);
        return 4;
    }

    /*
     * Core Decryption Algorithm:
     * Identical to encryption due to XOR symmetry.
     * encrypted_byte ^ key_byte = original_byte
     * Process in chunks, cycling through the passkey array.
     */
    key_index = 0;
    while ((bytes_read = fread(buffer, 1, BUFFER_SIZE, input_fp)) > 0) {
        for (i = 0; i < bytes_read; i++) {
            /* XOR each encrypted byte with the key to restore original */
            buffer[i] = buffer[i] ^ (unsigned char)passkey[key_index];
            /* Cycle key index with modulo */
            key_index = (key_index + 1) % key_len;
        }
        /* Write decrypted chunk to output */
        if (fwrite(buffer, 1, bytes_read, output_fp) != bytes_read) {
            fprintf(stderr, "Error: Write failure on output file.\n");
            fclose(input_fp);
            fclose(output_fp);
            return 5;
        }
        total_bytes += bytes_read;
    }

    /* Check for read errors */
    if (ferror(input_fp)) {
        fprintf(stderr, "Error: Read failure on encrypted file.\n");
        fclose(input_fp);
        fclose(output_fp);
        return 6;
    }

    /* Cleanup */
    fclose(input_fp);
    fclose(output_fp);

    /* Output success marker with byte count */
    fprintf(stdout, "OK:%zu", total_bytes);
    return 0;
}
