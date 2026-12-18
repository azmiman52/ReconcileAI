package dev.reconcile;

import org.junit.jupiter.api.Test;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.*;
import java.util.*;
import java.io.ByteArrayOutputStream;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class FormatsTest {
    @Test void documentsRoundTrip() throws Exception {
        var lines=List.of("order_id,amount_idr,date","O1,101,2026-12-01");
        try(var pdf=new PDDocument(); var out=new ByteArrayOutputStream()) {
            var page=new PDPage();
            pdf.addPage(page);
            try(var stream=new PDPageContentStream(pdf,page)){
                stream.beginText();
                stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA),12);
                stream.newLineAtOffset(40,600);
                for(String line:lines){ stream.showText(line); stream.newLineAtOffset(0,-16); }
                stream.endText();
            }
            pdf.save(out);
            assertEquals("101",Matching.parse("orders",InputFiles.decode("orders",out.toByteArray())).getFirst().amountIdr());
        }
        try(var book=new XSSFWorkbook();var out=new ByteArrayOutputStream()){
            var sheet=book.createSheet();
            int n=0;
            for(String line:lines){
                var row=sheet.createRow(n++);
                int j=0;
                for(String f:line.split(",")) row.createCell(j++).setCellValue(f);
            }
            book.write(out);
            assertEquals("O1",Matching.parse("orders",InputFiles.decode("orders",out.toByteArray())).getFirst().orderId());
            out.reset();
            sheet.getRow(1).getCell(1).setCellFormula("1+1");
            book.write(out);
            assertThrows(Matching.Invalid.class,()->InputFiles.decode("orders",out.toByteArray()));
            sheet.getRow(1).getCell(1).removeFormula();
            sheet.getRow(1).getCell(1).setCellValue("101");
            sheet.getRow(1).getCell(0).setCellValue(1);
            out.reset();
            book.write(out);
            assertThrows(Matching.Invalid.class,()->InputFiles.decode("orders",out.toByteArray()));
        }
    }
    @Test void exactFxSplitRefundAndAmbiguity(){
        String header="order_id,amount,currency,idr_rate,date\n";
        var orders=Matching.parse("orders",(header+"A,2.50,USD,16000,2026-01-01\nB,10,IDR,1,2026-01-01\nC,15,IDR,1,2026-01-01").getBytes(UTF_8));
        String settlements="""
            settlement_id,order_id,amount,currency,idr_rate,kind,date
            S1,A,30000,IDR,1,PART,2026-01-02
            S2,A,10000,IDR,1,PART,2026-01-02
            S3,B,5,IDR,1,REFUND,2026-01-02
            S4,C,5,IDR,1,PART,2026-01-02
            """;
        var rows=new ArrayList<>(orders);
        rows.addAll(Matching.parse("settlements",settlements.getBytes(UTF_8)));
        var result=Matching.group(rows);
        assertEquals(List.of("MATCHED","REFUND_REVIEW","PARTIAL"),result.stream().map(Matching.Group::classification).toList());
        assertEquals("-5",result.get(1).receivedIdr());
        assertEquals("40000",result.getFirst().receivedIdr());
        assertThrows(Matching.Invalid.class,()->Matching.parse("orders",(header+"C,1.01,EUR,1.02,2026-01-01").getBytes(UTF_8)));
        assertTrue(ReconciliationController.near("ABC001","ABC01"));
        assertFalse(ReconciliationController.near("ABC","CD"));
    }
}
